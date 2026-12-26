"""Runs the image model on an NVIDIA graphics card: FLUX.2 Klein through diffusers (PyTorch, CUDA).

The Windows and Linux counterpart of engine.py, which runs the same model on a
Mac. The thread, the queue and what the app is told are the ones of engine.py;
only loading the model, making an image and freeing the memory differ.

The weights are the 4-bit ones by default (SDNQ): about 12.6 GB on disk, against
32 GB at full precision. A card with little memory cannot hold a whole part of
the model at once, so the parts are moved to the card piece by piece while they
work ("offload", see OFFLOADS).
"""

from __future__ import annotations

import gc
import logging
import os
import sys
import time

from .engine import Engine, Rejection, Stop
from .jobs import Job

log = logging.getLogger("webmedia_local")

#: The Hugging Face repository of each model's weights, by the bits they are stored in (None: full precision).
CUDA_WEIGHTS: dict[str, dict[int | None, str]] = {
    "flux2-klein-9b": {
        4: "Disty0/FLUX.2-klein-9B-SDNQ-4bit-dynamic-svd-r32",
        None: "black-forest-labs/FLUX.2-klein-9B",
    },
}

#: How the model shares the card's memory with the computer's:
#: none: everything stays on the card (the fastest, needs the most memory);
#: model: one part at a time (text encoder, then the diffusion model, then the VAE);
#: group: one layer of a part at a time, for a card that cannot hold a whole part;
#: auto: picked from the card's free memory when the model is loaded.
OFFLOADS = ("auto", "none", "model", "group")

#: Free memory on the card, in GB, from which each way of offloading is picked by "auto" for 4-bit weights.
AUTO_NONE_GB = 16.0
AUTO_MODEL_GB = 9.0
#: Windows lends the card the computer's memory when its own is full, which is many times slower
#: than the card's. The model is kept this many GB under what was free on the card, so it never borrows.
WINDOWS_MARGIN_GB = 0.4
#: Memory Windows must still be able to promise (RAM and page file together) beyond the size of
#: the weights, in GB, for the model to load and the card's driver to keep working.
COMMIT_SPARE_GB = 2.0


class CudaEngine(Engine):
    def __init__(self, queue, *, offload: str = "auto", **options):
        super().__init__(queue, **options)
        weights = CUDA_WEIGHTS.get(self.model)
        if weights is None:
            raise ValueError(
                f"'{self.model}' is not served on an NVIDIA card yet. Served: {', '.join(CUDA_WEIGHTS)}."
            )
        if self.quantize not in weights:
            sizes = ", ".join("none" if bits is None else str(bits) for bits in weights)
            raise ValueError(f"{self.model} comes in these sizes on an NVIDIA card: -q {sizes}.")
        if offload not in OFFLOADS:
            raise ValueError(f"--offload must be one of: {', '.join(OFFLOADS)}.")
        self.repo = weights[self.quantize]
        self.offload = offload
        self.placed = "none"
        #: Layers are sent to the card a layer ahead (see _place). Given up for the plain way when it fails.
        self.stream = True
        self._pipe = None

    # ---- loading and freeing -------------------------------------------

    def _load(self) -> None:
        if self._pipe is not None:
            return
        self.state = "loading"
        started = time.monotonic()
        log.info("Loading %s (%s)…", self.model, f"{self.quantize}-bit" if self.quantize else "full precision")
        try:
            if self.offline:
                # The weights are on this computer already: never ask the Hub, so a run needs no network.
                os.environ.setdefault("HF_HUB_OFFLINE", "1")
            import torch

            if not torch.cuda.is_available():
                raise RuntimeError(
                    "PyTorch finds no NVIDIA graphics card (CUDA). Update the card's driver, "
                    "and check `nvidia-smi` lists the card."
                )
            self._check_memory()
            if self.quantize is not None:
                import sdnq  # noqa: F401  (registers the 4-bit format with diffusers and transformers)
            from diffusers import Flux2KleinPipeline

            pipe = Flux2KleinPipeline.from_pretrained(
                self.repo, dtype=torch.bfloat16, local_files_only=self.offline
            )
            pipe.set_progress_bar_config(disable=True)
            self._place(pipe, torch)
        except Exception as error:
            self.state = "cold"
            self.load_error = self._load_message(error)
            raise RuntimeError(self.load_error) from error
        self._pipe = pipe
        self.load_error = None
        self.state = "ready"
        log.info("Model ready in %.0f s.", time.monotonic() - started)

    def _check_memory(self) -> None:
        """Refuses to load when Windows cannot promise the memory the weights take.

        Past that point the card's driver fails with errors that name something else
        ("shared object initialization failed"), and other programs start to fail too.
        """
        free = _windows_commit_free_gb()
        if free is None:
            return
        need = self._weights_gb() + COMMIT_SPARE_GB
        if free < need:
            raise RuntimeError(
                f"Windows is nearly out of memory for programs: {free:.1f} GB can still be promised "
                f"(RAM and page file together), and the model takes about {need:.0f} GB. "
                "Close programs that use a lot of memory, or restart the computer, and try again."
            )

    def _weights_gb(self) -> float:
        """The size of the weights on disk, which is about what they take in memory."""
        try:
            from pathlib import Path

            from huggingface_hub import snapshot_download

            folder = Path(snapshot_download(self.repo, local_files_only=True))
            return sum(f.stat().st_size for f in folder.rglob("*.safetensors")) / 1024**3
        except Exception:  # noqa: BLE001
            # Not downloaded yet, or not readable: the load itself says so.
            return 0.0

    def _place(self, pipe, torch) -> None:
        """Puts the model where it runs: on the card, or in the computer's memory with parts moved over as they work."""
        offload = self.offload
        free, total = (value / 1024**3 for value in torch.cuda.mem_get_info())
        if sys.platform == "win32":
            torch.cuda.set_per_process_memory_fraction(max(free - WINDOWS_MARGIN_GB, 1.0) / total)
        if offload == "auto":
            # Full precision is about three times the size of the 4-bit weights.
            scale = 1.0 if self.quantize else 3.0
            if free >= AUTO_NONE_GB * scale:
                offload = "none"
            elif free >= AUTO_MODEL_GB * scale:
                offload = "model"
            else:
                offload = "group"
            log.info("Graphics card: %.1f GB free of %.1f GB, offload: %s.", free, total, offload)
        if offload == "none":
            pipe.to("cuda")
        elif offload == "model":
            pipe.enable_model_cpu_offload()
        else:
            from diffusers.hooks import apply_group_offloading

            # Layer by layer. With a stream the next layer is sent while this one works, from
            # memory pinned as it is needed: pinning a whole part at once is more than Windows hands out.
            stream = dict(use_stream=True, low_cpu_mem_usage=True) if self.stream else {}
            for part in (pipe.text_encoder, pipe.transformer):
                apply_group_offloading(
                    part,
                    onload_device=torch.device("cuda"),
                    offload_device=torch.device("cpu"),
                    offload_type="leaf_level",
                    **stream,
                )
            pipe.vae.to("cuda")
        # The VAE decodes a large picture in tiles, so its memory does not grow with the picture.
        pipe.vae.enable_tiling()
        self.placed = offload

    def _load_message(self, error: Exception) -> str:
        text = f"{type(error).__name__}: {error}"
        if "Windows is nearly out of memory" in text or "PyTorch finds no NVIDIA" in text:
            return str(error)
        missing = any(
            word in text
            for word in ("LocalEntryNotFound", "offline", "OfflineMode", "not find", "No such file", "local_files_only")
        )
        if missing and self.offline:
            return (
                f"The weights of {self.model} are not on this computer. Download them once with "
                f"`uv run hf download {self.repo}` in the local_service folder, "
                "or start the service with --allow-download."
            )
        if "401" in text or "403" in text or "gated" in text.lower():
            return (
                f"Hugging Face refused the download of {self.repo}. Agree to the licence on the model's page "
                "and sign in with `uv run hf auth login`."
            )
        return f"Could not load {self.model}: {text}"

    def _unload(self) -> None:
        if self._pipe is None:
            return
        self._pipe = None
        self._free()
        self.state = "cold"
        log.info("Idle for %.0f min: model freed from memory.", self.idle_seconds / 60)

    @staticmethod
    def _free() -> None:
        gc.collect()
        try:
            import torch

            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except ImportError:
            pass

    # ---- one image -----------------------------------------------------

    def _make(self, job: Job) -> None:
        self.current = job
        request = job.request
        try:
            if self._pipe is None:
                self.queue.progress(job, "loading")
                self._load()
            self._check(job)
            self.queue.progress(job, "encoding")
            log.info(
                "Image %s: %dx%d, %d steps, %d reference(s), seed %d",
                job.id[:8], request.width, request.height, request.steps, len(request.images), request.seed,
            )
            references = [self._flatten(image) for image in self._open_references(request.images)]

            def step_done(_pipe, index, _timestep, tensors):
                last = index + 1 >= request.steps
                self.queue.progress(job, "decoding" if last else "denoising", index + 1)
                self._check(job)
                return tensors

            try:
                image = self._draw(self._pipe, request, references, step_done, job)
            except Exception as error:  # noqa: BLE001
                if not self._plainer(error):
                    raise
                # The stream failed (out of memory, or the card refused it): load again the plain way,
                # which takes less and asks less of the driver, and try once more.
                log.warning(
                    "Image %s: %s. Loading the model again without the stream.",
                    job.id[:8], _first_line(error),
                )
                self.queue.progress(job, "loading", 0)
                self._pipe = None
                self._free()
                self.stream = False
                self._load()
                self._check(job)
                self.queue.progress(job, "encoding")
                image = self._draw(self._pipe, request, references, step_done, job)
            data, mime = self._encode(image, request.format)
            self.queue.succeed(job, data, mime)
            log.info("Image %s done in %.0f s.", job.id[:8], (job.finished or 0) - (job.started or 0))
        except Stop:
            self._after_stop()
            self.queue.cancelled(job)
            log.info("Image %s cancelled.", job.id[:8])
        except Rejection as error:
            self.queue.fail(job, "input", str(error))
        except Exception as error:  # noqa: BLE001
            self._after_stop()
            if self._pipe is None:
                # A failed load says what to do about it.
                self.queue.fail(job, "server", str(error))
                log.error("Image %s failed: %s", job.id[:8], error)
            elif _card_error(error) and not _out_of_memory(error):
                # After such an error the card answers nothing more from this model: drop it,
                # so the next image starts from a fresh load.
                self._pipe = None
                self.state = "cold"
                free = _windows_commit_free_gb()
                short = free is not None and free < COMMIT_SPARE_GB
                self.load_error = (
                    f"The graphics card refused the work ({_first_line(error)}). "
                    + (
                        f"Windows is nearly out of memory for programs ({free:.1f} GB left to promise): "
                        "close programs that use a lot of memory, then stop the local service and start it again."
                        if short
                        else "If the next image fails the same way, stop the local service and start it again."
                    )
                )
                self._free()
                self.queue.fail(job, "server", self.load_error)
                log.exception("Image %s failed", job.id[:8])
            elif _out_of_memory(error):
                self.queue.fail(
                    job,
                    "server",
                    "The graphics card ran out of memory. Pick a smaller size, close other programs "
                    "that use the card, or start the service with --offload group.",
                )
                log.error("Image %s failed: out of memory on the card.", job.id[:8])
            else:
                self.queue.fail(job, "server", f"The model failed: {type(error).__name__}: {error}")
                log.exception("Image %s failed", job.id[:8])
        finally:
            self.current = None
            image = references = None  # noqa: F841
            self._free()

    def _draw(self, pipe, request, references, step_done, job: Job):
        import torch

        with torch.inference_mode():
            # The words are read first, on their own, so the job can say when the drawing starts.
            embeds, _ = pipe.encode_prompt(prompt=request.prompt, device=torch.device("cuda"))
            self._check(job)
            self.queue.progress(job, "denoising", 0)
            result = pipe(
                image=references or None,
                prompt_embeds=embeds,
                width=request.width,
                height=request.height,
                num_inference_steps=request.steps,
                # The distilled model takes no guidance.
                guidance_scale=1.0,
                # Drawn on the processor, so a seed makes the same picture on any card.
                generator=torch.Generator("cpu").manual_seed(request.seed),
                callback_on_step_end=step_done,
            )
        return result.images[0]

    def _plainer(self, error: Exception) -> bool:
        """Whether a run that failed is worth one more try without the stream."""
        return self.placed == "group" and self.stream and (_out_of_memory(error) or _card_error(error))

    def _check(self, job: Job) -> None:
        if job.cancel or self.queue.orphaned(job):
            raise Stop()

    def _after_stop(self) -> None:
        """A run that ended early leaves its part on the card: put it back so the next run starts clean."""
        if self._pipe is not None and self.placed == "model":
            try:
                self._pipe.maybe_free_model_hooks()
            except Exception:  # noqa: BLE001
                log.debug("Could not move the model off the card after a stopped run.", exc_info=True)

    @staticmethod
    def _flatten(image):
        """The model reads three colours: a see-through reference is laid on white."""
        if image.mode == "RGB":
            return image
        import PIL.Image

        rgba = image.convert("RGBA")
        white = PIL.Image.new("RGB", rgba.size, (255, 255, 255))
        white.paste(rgba, mask=rgba.getchannel("A"))
        return white


def _windows_commit_free_gb() -> float | None:
    """How much memory Windows can still promise to programs (RAM and page file), in GB; None elsewhere."""
    if sys.platform != "win32":
        return None
    try:
        import ctypes

        class Status(ctypes.Structure):
            _fields_ = [
                ("length", ctypes.c_ulong),
                ("load", ctypes.c_ulong),
                ("total_phys", ctypes.c_ulonglong),
                ("avail_phys", ctypes.c_ulonglong),
                ("total_page_file", ctypes.c_ulonglong),
                ("avail_page_file", ctypes.c_ulonglong),
                ("total_virtual", ctypes.c_ulonglong),
                ("avail_virtual", ctypes.c_ulonglong),
                ("avail_extended_virtual", ctypes.c_ulonglong),
            ]

        status = Status()
        status.length = ctypes.sizeof(Status)
        if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return None
        return status.avail_page_file / 1024**3
    except Exception:  # noqa: BLE001
        return None


def _card_error(error: Exception) -> bool:
    """An error of the card or its driver, not of the request."""
    return type(error).__name__ == "AcceleratorError" or "CUDA error" in str(error)


def _first_line(error: Exception) -> str:
    return (str(error).strip().splitlines() or [type(error).__name__])[0]


def _out_of_memory(error: Exception) -> bool:
    """The card's memory, or the memory pinned for it, ran out (PyTorch names the two differently)."""
    return type(error).__name__ == "OutOfMemoryError" or "out of memory" in str(error).lower()
