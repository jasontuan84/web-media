"""Runs the image model: FLUX.2 Klein through mflux (MLX, Apple Silicon).

One thread owns the model. It loads the weights on the first request, makes
one image at a time from the queue, and frees the weights again after a while
without requests, so the memory goes back to the rest of the Mac. MLX work
stays on that thread from load to unload.

mflux has two classes for FLUX.2 Klein: one for text to image, one for
editing with reference images. Both take the same weights, so the weights are
loaded once and the second class is given the first one's parts.
"""

from __future__ import annotations

import gc
import io
import logging
import os
import tempfile
import threading
import time
from pathlib import Path

from .jobs import Job, JobQueue

log = logging.getLogger("webmedia_local")

#: What the app is told about each model this service can serve, by mflux model name.
KNOWN_MODELS: dict[str, dict] = {
    "flux2-klein-9b": {"name": "FLUX.2 Klein 9B", "steps": 4, "maxImages": 4},
    "flux2-klein-9b-kv": {"name": "FLUX.2 Klein 9B KV", "steps": 4, "maxImages": 4},
    "flux2-klein-4b": {"name": "FLUX.2 Klein 4B", "steps": 4, "maxImages": 4},
}

#: References are scaled to this longest side before the model sees them: it conditions on a megapixel at most.
REFERENCE_MAX_SIDE = 2048
#: A reference with more pixels than this is refused before it is decoded.
REFERENCE_MAX_PIXELS = 64_000_000


class Stop(Exception):
    """Raised inside the denoising loop to end a cancelled job."""


class Progress:
    """mflux's callbacks, turned into the job's progress. Registered once per loaded model."""

    def __init__(self, engine: Engine):
        self.engine = engine

    def _job(self) -> Job | None:
        return self.engine.current

    def _check(self, job: Job) -> None:
        if job.cancel or self.engine.queue.orphaned(job):
            raise Stop()

    def call_before_loop(self, seed, prompt, latents, config, **_):
        job = self._job()
        if job:
            self._check(job)
            self.engine.queue.progress(job, "denoising", 0)

    def call_in_loop(self, t, seed, prompt, latents, config, time_steps):
        job = self._job()
        if job:
            # mflux calls this before it evaluates the step, and MLX is lazy: without this
            # the step would be counted when it starts, not when it is done.
            import mlx.core as mx

            mx.eval(latents)
            self.engine.queue.progress(job, "denoising", t + 1)
            self._check(job)

    def call_after_loop(self, seed, prompt, latents, config):
        job = self._job()
        if job:
            self.engine.queue.progress(job, "decoding")


class Engine:
    def __init__(
        self,
        queue: JobQueue,
        *,
        model: str = "flux2-klein-9b",
        quantize: int | None = 8,
        idle_seconds: float = 900,
        offline: bool = True,
    ):
        if model not in KNOWN_MODELS:
            raise ValueError(f"Unknown model '{model}'. Known: {', '.join(KNOWN_MODELS)}.")
        self.queue = queue
        self.model = model
        self.quantize = quantize
        self.idle_seconds = idle_seconds
        self.offline = offline
        #: cold (not in memory), loading, or ready.
        self.state = "cold"
        self.current: Job | None = None
        self.load_error: str | None = None
        self._txt2img = None
        self._edit = None
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name="engine", daemon=True)

    # ---- what the HTTP side reads --------------------------------------

    def models(self) -> dict[str, dict]:
        """The models this process serves, by id."""
        info = KNOWN_MODELS[self.model]
        return {self.model: {**info, "quantize": self.quantize, "state": self.state}}

    def start(self, preload: bool = False) -> None:
        self._preload = preload
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        with self.queue.changed:
            self.queue.changed.notify_all()

    # ---- the engine thread ---------------------------------------------

    def _run(self) -> None:
        if self._preload:
            try:
                self._load()
            except Exception as error:  # noqa: BLE001
                log.error("Could not load the model: %s", error)
        while not self._stop.is_set():
            # With the model in memory, wake up to free it once it has been idle long enough.
            waiting_to_unload = self.state == "ready" and self.idle_seconds > 0
            job = self.queue.take(self.idle_seconds if waiting_to_unload else 5)
            if self._stop.is_set():
                break
            if job is None:
                if waiting_to_unload:
                    self._unload()
                continue
            self._make(job)

    def _load(self) -> None:
        if self._txt2img is not None:
            return
        self.state = "loading"
        started = time.monotonic()
        log.info("Loading %s (%s)…", self.model, f"{self.quantize}-bit" if self.quantize else "full precision")
        try:
            if self.offline:
                # The weights are on this Mac already: never ask the Hub, so a run needs no network.
                os.environ.setdefault("HF_HUB_OFFLINE", "1")
            from mlx import nn

            from mflux.models.common.config.model_config import AVAILABLE_MODELS
            from mflux.models.flux2.variants import Flux2Klein, Flux2KleinEdit

            txt2img = Flux2Klein(model_config=AVAILABLE_MODELS[self.model], quantize=self.quantize)
            # The edit class on the same weights: an MLX module keeps its layers as dict items
            # and everything else as attributes, so both are handed over.
            edit = Flux2KleinEdit.__new__(Flux2KleinEdit)
            nn.Module.__init__(edit)
            for key, value in txt2img.items():
                edit[key] = value
            edit.__dict__.update(txt2img.__dict__)
            # Shared with the edit model through the line above: one registration serves both.
            txt2img.callbacks.register(Progress(self))
        except Exception as error:
            self.state = "cold"
            self.load_error = self._load_message(error)
            raise RuntimeError(self.load_error) from error
        self._txt2img, self._edit = txt2img, edit
        self.load_error = None
        self.state = "ready"
        log.info("Model ready in %.0f s.", time.monotonic() - started)

    def _load_message(self, error: Exception) -> str:
        text = f"{type(error).__name__}: {error}"
        missing = any(word in text for word in ("LocalEntryNotFound", "offline", "OfflineMode", "not find", "No such file"))
        if missing and self.offline:
            quant = f" -q {self.quantize}" if self.quantize else ""
            return (
                f"The weights of {self.model} are not on this Mac. Download them once with "
                f"`mflux-generate-flux2 --model {self.model}{quant} --prompt test --steps 1`, "
                "or start the service with --allow-download."
            )
        return f"Could not load {self.model}: {text}"

    def _unload(self) -> None:
        if self._txt2img is None:
            return
        import mlx.core as mx

        self._txt2img = self._edit = None
        gc.collect()
        mx.clear_cache()
        self.state = "cold"
        log.info("Idle for %.0f min: model freed from memory.", self.idle_seconds / 60)

    def _make(self, job: Job) -> None:
        import mlx.core as mx

        self.current = job
        request = job.request
        try:
            if self._txt2img is None:
                self.queue.progress(job, "loading")
                self._load()
            if job.cancel:
                raise Stop()
            self.queue.progress(job, "encoding")
            log.info(
                "Image %s: %dx%d, %d steps, %d reference(s), seed %d",
                job.id[:8], request.width, request.height, request.steps, len(request.images), request.seed,
            )
            with tempfile.TemporaryDirectory(prefix="webmedia-local-") as folder:
                paths = self._references(request.images, Path(folder))
                if paths:
                    result = self._edit.generate_image(
                        seed=request.seed,
                        prompt=request.prompt,
                        num_inference_steps=request.steps,
                        width=request.width,
                        height=request.height,
                        image_paths=paths,
                    )
                else:
                    result = self._txt2img.generate_image(
                        seed=request.seed,
                        prompt=request.prompt,
                        num_inference_steps=request.steps,
                        width=request.width,
                        height=request.height,
                    )
            data, mime = self._encode(result.image, request.format)
            self.queue.succeed(job, data, mime)
            log.info("Image %s done in %.0f s.", job.id[:8], (job.finished or 0) - (job.started or 0))
        except Stop:
            self.queue.cancelled(job)
            log.info("Image %s cancelled.", job.id[:8])
        except Rejection as error:
            self.queue.fail(job, "input", str(error))
        except RuntimeError as error:
            # A failed load says what to do about it; anything else is the model's own error.
            kind = "server"
            self.queue.fail(job, kind, str(error))
            log.error("Image %s failed: %s", job.id[:8], error)
        except Exception as error:  # noqa: BLE001
            if type(error).__name__ == "StopImageGenerationException":
                self.queue.cancelled(job)
            else:
                self.queue.fail(job, "server", f"The model failed: {type(error).__name__}: {error}")
                log.exception("Image %s failed", job.id[:8])
        finally:
            self.current = None
            result = None
            gc.collect()
            mx.clear_cache()

    @staticmethod
    def _open_references(images: list[bytes]) -> list:
        """Checks each reference is a real image and returns it ready for the model, as PIL images."""
        if not images:
            return []
        import PIL.Image
        import PIL.ImageOps

        PIL.Image.MAX_IMAGE_PIXELS = REFERENCE_MAX_PIXELS
        opened = []
        for index, data in enumerate(images):
            try:
                image = PIL.Image.open(io.BytesIO(data))
                image.load()
                image = PIL.ImageOps.exif_transpose(image)
            except Exception as error:  # noqa: BLE001
                raise Rejection(f"Image {index + 1} could not be read: {error}") from None
            if min(image.size) < 16:
                raise Rejection(f"Image {index + 1} is too small.")
            if max(image.size) > REFERENCE_MAX_SIDE:
                image.thumbnail((REFERENCE_MAX_SIDE, REFERENCE_MAX_SIDE), PIL.Image.LANCZOS)
            if image.mode not in ("RGB", "RGBA"):
                image = image.convert("RGBA" if "A" in image.getbands() or "transparency" in image.info else "RGB")
            opened.append(image)
        return opened

    @classmethod
    def _references(cls, images: list[bytes], folder: Path) -> list[str]:
        """Writes the checked references where mflux reads them."""
        paths: list[str] = []
        for index, image in enumerate(cls._open_references(images)):
            path = folder / f"reference-{index + 1}.png"
            # No metadata is written: only the pixels go on.
            image.save(path, format="PNG", compress_level=1)
            paths.append(str(path))
        return paths

    @staticmethod
    def _encode(image, fmt: str) -> tuple[bytes, str]:
        """The finished image as bytes, without the prompt or any other metadata in the file."""
        out = io.BytesIO()
        if fmt == "jpeg":
            image.convert("RGB").save(out, format="JPEG", quality=95, subsampling=0)
            return out.getvalue(), "image/jpeg"
        image.save(out, format="PNG", compress_level=4)
        return out.getvalue(), "image/png"


class Rejection(Exception):
    """A reference image the engine cannot use."""
