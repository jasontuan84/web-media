"""Starts the service: `webmedia-local`, or `python -m webmedia_local`."""

from __future__ import annotations

import argparse
import logging
import os
import platform
import sys

from . import __version__
from .engine import KNOWN_MODELS, Engine
from .engine_cuda import OFFLOADS, CudaEngine
from .jobs import JobQueue
from .server import LOOPBACK_HOSTS, Service

#: The pages allowed to call without any flag: the hosted app, and the app's dev and preview servers.
DEFAULT_ORIGINS = (
    "https://web-media.tuanquynh.com",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
)


def default_engine() -> str:
    """mflux on a Mac with Apple Silicon, diffusers (NVIDIA, CUDA) on anything else."""
    return "mflux" if sys.platform == "darwin" and platform.machine() == "arm64" else "diffusers"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="webmedia-local",
        description="Serves an image model installed on this computer to the WebMedia app.",
    )
    parser.add_argument("--host", default="127.0.0.1", help="Address to listen on. Default: 127.0.0.1 (this computer only).")
    parser.add_argument("--port", type=int, default=8765, help="Port to listen on. Default: 8765.")
    parser.add_argument(
        "--model",
        default="flux2-klein-9b",
        choices=sorted(KNOWN_MODELS),
        help="The model to serve. Default: flux2-klein-9b.",
    )
    parser.add_argument(
        "--engine",
        default=default_engine(),
        choices=["mflux", "diffusers"],
        help="What runs the model: mflux (a Mac with Apple Silicon) or diffusers (an NVIDIA card). "
        "Default: the one for this computer.",
    )
    parser.add_argument(
        "--quantize",
        "-q",
        default=None,
        choices=["3", "4", "5", "6", "8", "none"],
        help="Bits of the weights to load. Default: 8 with mflux, 4 with diffusers (which also takes none).",
    )
    parser.add_argument(
        "--offload",
        default="auto",
        choices=OFFLOADS,
        help="With diffusers, how the model shares the card's memory with the computer's: none, model "
        "(one part at a time) or group (one layer at a time, for a small card). Default: auto, from the free memory.",
    )
    parser.add_argument(
        "--origin",
        action="append",
        default=[],
        metavar="URL",
        help="Another page allowed to call, e.g. https://example.com. Repeat for several; * allows any page.",
    )
    parser.add_argument(
        "--idle-minutes",
        type=float,
        default=15,
        help="Free the model from memory after this long without a request (0: keep it). Default: 15.",
    )
    parser.add_argument(
        "--max-megapixels",
        type=float,
        default=4.2,
        help="The largest image made, in megapixels. Default: 4.2 (2048x2048).",
    )
    parser.add_argument("--preload", action="store_true", help="Load the model at start, not on the first request.")
    parser.add_argument(
        "--allow-download",
        action="store_true",
        help="Let the model's weights be downloaded from Hugging Face when they are not on this computer.",
    )
    parser.add_argument("--verbose", "-v", action="store_true", help="Log every request.")
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(message)s",
        datefmt="%H:%M:%S",
    )
    log = logging.getLogger("webmedia_local")
    # --verbose is for this service's own lines, not for the libraries under it.
    for noisy in ("PIL", "urllib3", "huggingface_hub", "filelock"):
        logging.getLogger(noisy).setLevel(logging.INFO)
    # It warns at every start that faster kernels it can do without are not installed.
    logging.getLogger("sdnq").setLevel(logging.ERROR)
    # The model's library draws a progress bar for every step: the log lines here say the same.
    os.environ.setdefault("TQDM_DISABLE", "1")

    origins = {*DEFAULT_ORIGINS, *(origin.rstrip("/") for origin in args.origin)}
    queue = JobQueue()
    quantize = args.quantize or ("8" if args.engine == "mflux" else "4")
    options = dict(
        model=args.model,
        quantize=None if quantize == "none" else int(quantize),
        idle_seconds=args.idle_minutes * 60,
        offline=not args.allow_download,
    )
    try:
        if args.engine == "mflux":
            engine = Engine(queue, **options)
        else:
            engine = CudaEngine(queue, offload=args.offload, **options)
    except ValueError as error:
        print(error, file=sys.stderr)
        return 2
    try:
        server = Service(
            (args.host, args.port),
            queue=queue,
            engine=engine,
            origins=origins,
            max_pixels=int(args.max_megapixels * 1_000_000),
        )
    except OSError as error:
        print(f"Could not listen on {args.host}:{args.port}: {error}", file=sys.stderr)
        return 1

    engine.start(preload=args.preload)
    log.info("WebMedia local service %s on http://%s:%d", __version__, args.host, args.port)
    log.info("Serving %s. In WebMedia: Settings, AI Connect, Local.", args.model)
    if args.host.lower() not in LOOPBACK_HOSTS:
        log.warning("Listening beyond this computer: anyone who can reach %s:%d can use the model.", args.host, args.port)
    if "*" in origins:
        log.warning("Any web page open in a browser on this computer may use the model (--origin *).")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log.info("Stopping.")
    finally:
        engine.stop()
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
