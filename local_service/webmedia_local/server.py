"""The HTTP side: a few JSON routes on loopback, for the WebMedia app in a browser.

    GET    /v1/health              what is served and how busy it is
    POST   /v1/images              ask for one image, answers at once with a job id
    GET    /v1/images/{id}         the job's state; ?wait=20 holds the answer until it changes
    GET    /v1/images/{id}/file    the finished image
    DELETE /v1/images/{id}         cancel

A browser page may call this service only when its origin is on the allowed
list: any other website open in the same browser is refused, and so is a
request that reached this port under another host name (DNS rebinding).
Programs on this Mac that send no Origin header (curl, scripts) are let in.
"""

from __future__ import annotations

import json
import logging
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from . import SERVICE, __version__
from .jobs import DONE, JobQueue, Rejected
from .validate import parse_request

log = logging.getLogger("webmedia_local")

#: The largest request body read: four references of a few megabytes each, base64, with room to spare.
MAX_BODY = 96 * 1024 * 1024
#: The longest a status request is held open.
MAX_WAIT = 30.0

LOOPBACK_HOSTS = ("127.0.0.1", "localhost", "[::1]", "::1")


def host_name(header: str) -> str:
    """The host of a Host header, without the port."""
    header = header.strip().lower()
    if header.startswith("["):
        return header.split("]")[0] + "]"
    return header.rsplit(":", 1)[0] if ":" in header else header


class Service(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, *, queue: JobQueue, engine, origins: set[str], max_pixels: int):
        super().__init__(address, Handler)
        self.queue = queue
        self.engine = engine
        #: Origins of the pages allowed to call, e.g. "https://web-media.tuanquynh.com"; "*" allows any.
        self.origins = origins
        self.max_pixels = max_pixels
        #: The names this service answers to: loopback, and the address it was bound to.
        self.hosts = {*LOOPBACK_HOSTS, str(address[0]).lower()}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = f"{SERVICE}/{__version__}"
    sys_version = ""
    server: Service

    # ---- plumbing ------------------------------------------------------

    def log_message(self, fmt, *args):  # noqa: A003
        log.debug("%s %s", self.address_string(), fmt % args)

    def parse_request(self) -> bool:
        # One handler serves every request of a connection: start each with its body unread.
        self._body_read = False
        return super().parse_request()

    def _unread_body(self) -> bool:
        """True when the request carries a body that was not read off the connection.

        Left there, those bytes would be parsed as the connection's next request, one with
        no Origin header: a page that was refused could smuggle a request in that way.
        """
        if self._body_read:
            return False
        return self.headers.get("Content-Length", "0").strip() != "0" or "Transfer-Encoding" in self.headers

    def _origin(self) -> str | None:
        return self.headers.get("Origin")

    def _origin_allowed(self) -> bool:
        origin = self._origin()
        if origin is None or "*" in self.server.origins or origin in self.server.origins:
            return True
        # A page served from this Mac itself (a dev or preview server, on whatever port it got).
        parts = urlsplit(origin)
        return parts.scheme == "http" and parts.hostname in ("localhost", "127.0.0.1", "::1")

    def _cors(self) -> None:
        origin = self._origin()
        if origin and self._origin_allowed():
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        # The app's pages are cross-origin isolated: say this answer may be read from them.
        self.send_header("Cross-Origin-Resource-Policy", "cross-origin")

    def _send(self, status: int, body: bytes, content_type: str, extra: dict | None = None) -> None:
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for name, value in (extra or {}).items():
            self.send_header(name, value)
        if self._unread_body():
            # Also ends the connection, so the unread bytes are never taken for a request.
            self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, status: int, value: dict) -> None:
        self._send(status, json.dumps(value).encode(), "application/json")

    def _error(self, status: int, kind: str, message: str) -> None:
        self._json(status, {"error": {"kind": kind, "message": message}})

    def _guard(self) -> bool:
        """Refuses a request from a page or under a host name this service does not know."""
        if host_name(self.headers.get("Host", "")) not in self.server.hosts:
            self._error(403, "auth", "This service answers only under its own address.")
            return False
        if not self._origin_allowed():
            self._error(
                403,
                "auth",
                f"The page at {self._origin()} is not allowed to use this service. "
                "Start the service with --origin to allow it.",
            )
            return False
        return True

    def _body(self) -> object:
        if "Transfer-Encoding" in self.headers:
            raise Rejected(400, "input", "Send the request with a Content-Length, not chunked.")
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise Rejected(411, "input", "The request needs a Content-Length.") from None
        if length > MAX_BODY:
            # The body is left unread: the answer closes the connection.
            raise Rejected(413, "input", "The request is too large. Send fewer or smaller images.")
        if length < 0:
            raise Rejected(400, "input", "The request's Content-Length is not valid.")
        data = self.rfile.read(length)
        self._body_read = True
        try:
            return json.loads(data)
        except (ValueError, UnicodeDecodeError):
            raise Rejected(400, "input", "The request body is not valid JSON.") from None

    def _route(self) -> tuple[list[str], dict]:
        parts = urlsplit(self.path)
        return [segment for segment in parts.path.split("/") if segment], parse_qs(parts.query)

    def _job(self, job_id: str):
        job = self.server.queue.get(job_id)
        if job is None:
            raise Rejected(404, "input", "No such image request: it may have been forgotten after a while.")
        return job

    def _handle(self, run) -> None:
        try:
            if self._guard():
                run()
        except Rejected as error:
            self._error(error.status, error.kind, error.message)
        except (BrokenPipeError, ConnectionResetError):
            pass  # the page went away
        except Exception:  # noqa: BLE001
            log.exception("Request failed")
            self._error(500, "server", "The local service hit an unexpected error. See its log.")

    # ---- routes --------------------------------------------------------

    def do_OPTIONS(self):  # noqa: N802
        # The browser's question before a cross-origin request: may this page call, and how.
        self.send_response(204 if self._origin_allowed() else 403)
        self._cors()
        if self._origin_allowed():
            self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            # A public page reaching a loopback address needs this said outright in Chromium.
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Content-Length", "0")
        if self._unread_body():
            self.send_header("Connection", "close")
        self.end_headers()

    def do_GET(self):  # noqa: N802
        self._handle(self._get)

    do_HEAD = do_GET  # noqa: N815

    def do_POST(self):  # noqa: N802
        self._handle(self._post)

    def do_DELETE(self):  # noqa: N802
        self._handle(self._delete)

    def _get(self) -> None:
        path, query = self._route()
        queue = self.server.queue
        if path == ["v1", "health"]:
            engine = self.server.engine
            self._json(
                200,
                {
                    "service": SERVICE,
                    "version": __version__,
                    "models": [{"id": model_id, **info} for model_id, info in engine.models().items()],
                    "queue": queue.counts(),
                    "maxPixels": self.server.max_pixels,
                    # How long the last image took, for an estimate; null before the first.
                    "lastSeconds": queue.last_seconds,
                    **({"problem": engine.load_error} if engine.load_error else {}),
                },
            )
            return
        if len(path) == 3 and path[:2] == ["v1", "images"]:
            job = self._job(path[2])
            try:
                wait = min(MAX_WAIT, max(0.0, float(query.get("wait", ["0"])[0])))
            except ValueError:
                wait = 0.0
            if wait:
                # Held until the job moves on: `seen` is what the client already knows.
                seen = queue.signature(job)
                known = query.get("known", [None])[0]
                if known is None or known == _token(seen):
                    queue.wait_change(job, seen, wait)
            view = queue.view(job)
            view["known"] = _token(queue.signature(job))
            self._json(200, view)
            return
        if len(path) == 4 and path[:2] == ["v1", "images"] and path[3] == "file":
            job = self._job(path[2])
            if job.status != DONE or job.data is None:
                raise Rejected(409, "input", "The image is not ready.")
            self._send(200, job.data, job.mime or "image/png")
            return
        raise Rejected(404, "input", "No such address on the local service.")

    def _post(self) -> None:
        path, _ = self._route()
        if path != ["v1", "images"]:
            raise Rejected(404, "input", "No such address on the local service.")
        engine = self.server.engine
        request = parse_request(self._body(), models=engine.models(), max_pixels=self.server.max_pixels)
        job = self.server.queue.add(request)
        view = self.server.queue.view(job)
        view["known"] = _token(self.server.queue.signature(job))
        self._json(202, view)

    def _delete(self) -> None:
        path, _ = self._route()
        if len(path) != 3 or path[:2] != ["v1", "images"]:
            raise Rejected(404, "input", "No such address on the local service.")
        job = self._job(path[2])
        self.server.queue.cancel(job)
        self._json(200, self.server.queue.view(job))


def _token(signature: tuple) -> str:
    """A job's state as one short string: the client sends it back to wait for the next change."""
    return "-".join("" if part is None else str(part) for part in signature)
