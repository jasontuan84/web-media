"""The queue, the request checks and the HTTP routes, with a stand-in for the model.

Run from local_service/:  uv run python -m unittest discover -s tests
"""

from __future__ import annotations

import base64
import json
import threading
import unittest
import urllib.error
import urllib.request

from webmedia_local.jobs import CANCELLED, DONE, ImageRequest, JobQueue, Rejected
from webmedia_local.server import Service, host_name
from webmedia_local.validate import parse_request, snap

MODELS = {"flux2-klein-9b": {"name": "FLUX.2 Klein 9B", "steps": 4, "maxImages": 4}}
PIXEL = base64.b64encode(b"\x89PNG not really").decode()
ORIGIN = "https://app.example"


class FakeEngine:
    """Finishes each job with four bytes, a step at a time, when told to."""

    load_error = None

    def __init__(self, queue: JobQueue):
        self.queue = queue
        self.go = threading.Event()
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()

    def models(self):
        return {key: {**value, "state": "ready", "quantize": 8} for key, value in MODELS.items()}

    def _run(self):
        while True:
            job = self.queue.take(None)
            self.queue.progress(job, "denoising", 1)
            self.go.wait()
            if job.cancel:
                self.queue.cancelled(job)
            else:
                self.queue.succeed(job, b"\x89PNG", "image/png")


class ValidateTest(unittest.TestCase):
    def parse(self, **body):
        return parse_request({"prompt": "a fox", **body}, models=MODELS, max_pixels=4_200_000)

    def test_defaults(self):
        request = self.parse()
        self.assertEqual((request.model, request.width, request.height, request.steps), ("flux2-klein-9b", 1024, 1024, 4))
        self.assertEqual(request.format, "png")
        self.assertTrue(0 <= request.seed < 2**31)

    def test_sides_round_up_to_16(self):
        self.assertEqual(snap(1080), 1088)
        self.assertEqual(snap(1024), 1024)
        request = self.parse(width=1080, height=1920)
        self.assertEqual((request.width, request.height), (1088, 1920))

    def test_images_as_data_uri_or_base64(self):
        request = self.parse(images=[f"data:image/png;base64,{PIXEL}", PIXEL])
        self.assertEqual(len(request.images), 2)
        self.assertTrue(request.images[0].startswith(b"\x89PNG"))

    def test_refusals(self):
        for body in (
            {"prompt": " "},
            {"width": 5000, "height": 5000},
            {"width": 64},
            {"steps": 0},
            {"steps": 99},
            {"seed": -1},
            {"seed": 1.5},
            {"format": "gif"},
            {"images": ["%%%"]},
            {"images": [PIXEL] * 5},
            {"images": "x"},
        ):
            with self.subTest(body=body), self.assertRaises(Rejected) as raised:
                self.parse(**body)
            self.assertEqual(raised.exception.status, 400)
        with self.assertRaises(Rejected) as raised:
            self.parse(model="other")
        self.assertEqual(raised.exception.status, 404)


class QueueTest(unittest.TestCase):
    def request(self):
        return ImageRequest(model="m", prompt="p", width=512, height=512, steps=4, seed=1, format="png")

    def test_order_position_and_cancel(self):
        queue = JobQueue()
        first, second, third = (queue.add(self.request()) for _ in range(3))
        self.assertEqual(queue.view(third)["position"], 2)
        queue.cancel(second)
        self.assertEqual(second.status, CANCELLED)
        self.assertEqual(queue.view(third)["position"], 1)
        self.assertIs(queue.take(0), first)
        self.assertEqual(queue.counts(), {"running": 1, "waiting": 1})
        queue.succeed(first, b"x", "image/png")
        self.assertEqual(queue.view(first)["file"], f"/v1/images/{first.id}/file")
        self.assertEqual(queue.counts(), {"running": 0, "waiting": 1})

    def test_full_queue_is_refused(self):
        queue = JobQueue(max_waiting=1)
        queue.add(self.request())
        with self.assertRaises(Rejected) as raised:
            queue.add(self.request())
        self.assertEqual(raised.exception.status, 429)

    def test_a_job_nobody_asks_about_is_dropped(self):
        queue = JobQueue(orphan_seconds=0.01)
        job = queue.add(self.request())
        job.seen -= 1
        self.assertIsNone(queue.take(0))
        self.assertEqual(job.status, CANCELLED)

    def test_wait_returns_on_change(self):
        queue = JobQueue()
        job = queue.add(self.request())
        seen = queue.signature(job)
        threading.Timer(0.05, lambda: queue.progress(job, "denoising", 2)).start()
        queue.wait_change(job, seen, 5)
        self.assertEqual(job.step, 2)


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.queue = JobQueue()
        self.engine = FakeEngine(self.queue)
        self.server = Service(
            ("127.0.0.1", 0), queue=self.queue, engine=self.engine, origins={ORIGIN}, max_pixels=4_200_000
        )
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def tearDown(self):
        self.engine.go.set()
        self.server.shutdown()
        self.server.server_close()

    def call(self, method, path, body=None, headers=None):
        request = urllib.request.Request(
            self.base + path,
            method=method,
            data=None if body is None else json.dumps(body).encode(),
            headers={"Content-Type": "application/json", **(headers or {})},
        )
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                return response.status, response.headers, response.read()
        except urllib.error.HTTPError as error:
            return error.code, error.headers, error.read()

    def test_refused_request_cannot_smuggle_another(self):
        # A refused page hides a second request in its body; on a kept-alive connection the
        # leftover bytes would be read as a request with no Origin, which is let in.
        import socket

        port = self.server.server_address[1]
        hidden = json.dumps({"prompt": "smuggled"}).encode()
        inner = (
            f"POST /v1/images HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
            f"Content-Type: application/json\r\nContent-Length: {len(hidden)}\r\n\r\n"
        ).encode() + hidden
        for method in ("POST", "GET", "OPTIONS"):
            outer = (
                f"{method} /v1/images HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
                f"Origin: https://evil.example\r\nContent-Type: text/plain\r\n"
                f"Content-Length: {len(inner)}\r\n\r\n"
            ).encode() + inner
            with socket.create_connection(("127.0.0.1", port), timeout=5) as sock:
                sock.sendall(outer)
                answer = b""
                while chunk := sock.recv(65536):
                    answer += chunk
            self.assertEqual(answer.count(b"HTTP/1.1 "), 1, method)
            self.assertIn(b"403", answer.split(b"\r\n")[0])
            self.assertIn(b"Connection: close", answer)
        self.assertEqual(self.queue.counts(), {"running": 0, "waiting": 0})

    def test_health(self):
        status, headers, body = self.call("GET", "/v1/health", headers={"Origin": ORIGIN})
        value = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual(value["service"], "webmedia-local")
        self.assertEqual(value["models"][0]["id"], "flux2-klein-9b")
        self.assertEqual(headers["Access-Control-Allow-Origin"], ORIGIN)

    def test_other_pages_and_host_names_are_refused(self):
        status, headers, _ = self.call("GET", "/v1/health", headers={"Origin": "https://evil.example"})
        self.assertEqual(status, 403)
        self.assertIsNone(headers["Access-Control-Allow-Origin"])
        status, _, _ = self.call("POST", "/v1/images", {"prompt": "x"}, {"Origin": "https://evil.example"})
        self.assertEqual(status, 403)
        status, _, _ = self.call("GET", "/v1/health", headers={"Host": "evil.example"})
        self.assertEqual(status, 403)
        # A page served from this Mac, on any port, is let in; one that only looks like it is not.
        self.assertEqual(self.call("GET", "/v1/health", headers={"Origin": "http://localhost:5174"})[0], 200)
        self.assertEqual(self.call("GET", "/v1/health", headers={"Origin": "http://127.0.0.1:3000"})[0], 200)
        self.assertEqual(self.call("GET", "/v1/health", headers={"Origin": "http://localhost.evil.example"})[0], 403)
        self.assertEqual(self.call("GET", "/v1/health", headers={"Origin": "https://localhost.evil.example"})[0], 403)
        self.assertEqual(self.call("GET", "/v1/health")[0], 200)

    def test_preflight(self):
        status, headers, _ = self.call(
            "OPTIONS", "/v1/images", headers={"Origin": ORIGIN, "Access-Control-Request-Method": "POST"}
        )
        self.assertEqual(status, 204)
        self.assertEqual(headers["Access-Control-Allow-Origin"], ORIGIN)
        self.assertEqual(headers["Access-Control-Allow-Private-Network"], "true")
        self.assertEqual(self.call("OPTIONS", "/v1/images", headers={"Origin": "https://evil.example"})[0], 403)

    def test_an_image_from_request_to_file(self):
        status, _, body = self.call("POST", "/v1/images", {"prompt": "a fox", "width": 512, "height": 512, "seed": 7})
        job = json.loads(body)
        self.assertEqual(status, 202)
        # Not ready yet.
        self.assertEqual(self.call("GET", job["file"] if "file" in job else f"/v1/images/{job['id']}/file")[0], 409)
        self.engine.go.set()
        for _ in range(20):
            _, _, body = self.call("GET", f"/v1/images/{job['id']}?wait=5&known={job['known']}")
            job = json.loads(body)
            if job["status"] == DONE:
                break
        self.assertEqual(job["status"], DONE)
        self.assertEqual(job["seed"], 7)
        status, headers, data = self.call("GET", job["file"])
        self.assertEqual((status, headers["Content-Type"], data), (200, "image/png", b"\x89PNG"))

    def test_cancel_and_errors(self):
        _, _, body = self.call("POST", "/v1/images", {"prompt": "a fox"})
        job = json.loads(body)
        status, _, body = self.call("DELETE", f"/v1/images/{job['id']}")
        self.assertEqual(status, 200)
        self.engine.go.set()
        for _ in range(20):
            _, _, body = self.call("GET", f"/v1/images/{job['id']}?wait=5")
            if json.loads(body)["status"] == CANCELLED:
                break
        self.assertEqual(json.loads(body)["status"], CANCELLED)

        status, _, body = self.call("POST", "/v1/images", {"prompt": ""})
        self.assertEqual((status, json.loads(body)["error"]["kind"]), (400, "input"))
        self.assertEqual(self.call("GET", "/v1/images/nope")[0], 404)
        self.assertEqual(self.call("GET", "/v1/nothing")[0], 404)

    def test_host_name(self):
        self.assertEqual(host_name("127.0.0.1:8765"), "127.0.0.1")
        self.assertEqual(host_name("LocalHost"), "localhost")
        self.assertEqual(host_name("[::1]:8765"), "[::1]")


if __name__ == "__main__":
    unittest.main()
