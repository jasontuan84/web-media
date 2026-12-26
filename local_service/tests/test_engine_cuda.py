"""The NVIDIA engine around the model: what it asks of the pipeline, steps, stopping, references.

A stand-in takes the pipeline's place, so no weights and no graphics card are needed.

Run from local_service/:  uv run python -m unittest discover -s tests
"""

from __future__ import annotations

import io
import unittest

try:
    import torch  # noqa: F401
    import PIL.Image
except ImportError:  # pragma: no cover
    torch = None

from webmedia_local.__main__ import main
from webmedia_local import engine_cuda
from webmedia_local.engine_cuda import CudaEngine
from webmedia_local.jobs import CANCELLED, DONE, ERROR, ImageRequest, JobQueue


def png(mode: str = "RGB", size: tuple[int, int] = (64, 48)) -> bytes:
    out = io.BytesIO()
    colour = {"RGBA": (200, 30, 30, 0), "L": 120}.get(mode, (200, 30, 30))
    PIL.Image.new(mode, size, colour).save(out, format="PNG")
    return out.getvalue()


class FakePipe:
    """Answers like Flux2KleinPipeline: reads the prompt, then calls back after every step."""

    def __init__(self, on_step=None, fail: Exception | None = None):
        self.calls: list[dict] = []
        self.on_step = on_step
        self.fail = fail
        self.freed = 0

    def encode_prompt(self, prompt, device):
        self.prompt = prompt
        return "embeds", "ids"

    def maybe_free_model_hooks(self):
        self.freed += 1

    def __call__(self, **options):
        self.calls.append(options)
        if self.fail:
            raise self.fail
        for index in range(options["num_inference_steps"]):
            if self.on_step:
                self.on_step(index)
            options["callback_on_step_end"](self, index, 0, {})

        class Result:
            images = [PIL.Image.new("RGB", (options["width"], options["height"]))]

        return Result()


@unittest.skipIf(torch is None, "PyTorch is not installed")
class CudaEngineTest(unittest.TestCase):
    def setUp(self):
        self.queue = JobQueue()
        self.engine = CudaEngine(self.queue, model="flux2-klein-9b", quantize=4)
        self.engine.placed = "model"
        self.engine.state = "ready"

    def run_job(self, pipe: FakePipe, **fields):
        request = ImageRequest(
            **{"model": "flux2-klein-9b", "prompt": "a fox", "width": 320, "height": 256, "steps": 4,
               "seed": 7, "format": "png", **fields}
        )
        self.engine._pipe = pipe
        job = self.queue.add(request)
        self.engine._make(self.queue.take(0))
        return job

    def test_text_to_image(self):
        pipe = FakePipe()
        job = self.run_job(pipe)
        self.assertEqual((job.status, job.step, job.mime), (DONE, 4, "image/png"))
        self.assertEqual(PIL.Image.open(io.BytesIO(job.data)).size, (320, 256))
        call = pipe.calls[0]
        self.assertEqual(pipe.prompt, "a fox")
        self.assertEqual((call["prompt_embeds"], call["image"]), ("embeds", None))
        self.assertEqual((call["width"], call["height"], call["num_inference_steps"]), (320, 256, 4))
        self.assertEqual(call["guidance_scale"], 1.0)
        self.assertIsNone(self.engine.current)

    def test_same_seed_same_noise(self):
        pipe = FakePipe()
        self.run_job(pipe)
        self.run_job(pipe)
        first, second = (torch.rand(3, generator=call["generator"]) for call in pipe.calls)
        self.assertTrue(torch.equal(first, second))

    def test_references_reach_the_model_as_rgb(self):
        pipe = FakePipe()
        job = self.run_job(pipe, images=[png("RGBA"), png("L")])
        self.assertEqual(job.status, DONE)
        images = pipe.calls[0]["image"]
        self.assertEqual([image.mode for image in images], ["RGB", "RGB"])
        # A see-through pixel is laid on white.
        self.assertEqual(images[0].getpixel((0, 0)), (255, 255, 255))

    def test_a_bad_reference_is_the_callers_error(self):
        pipe = FakePipe()
        job = self.run_job(pipe, images=[b"not an image"])
        self.assertEqual((job.status, job.error["kind"]), (ERROR, "input"))
        self.assertEqual(pipe.calls, [])

    def test_cancel_stops_at_the_next_step(self):
        seen = []

        def on_step(index):
            seen.append(index)
            if index == 1:
                self.queue.cancel(job_box[0])

        job_box = []
        pipe = FakePipe(on_step)
        request = ImageRequest("flux2-klein-9b", "a fox", 320, 256, 4, 7, "png")
        self.engine._pipe = pipe
        job_box.append(self.queue.add(request))
        self.engine._make(self.queue.take(0))
        self.assertEqual(job_box[0].status, CANCELLED)
        self.assertEqual(seen, [0, 1])
        self.assertEqual(pipe.freed, 1)

    def test_out_of_memory_says_what_to_do(self):
        job = self.run_job(FakePipe(fail=torch.OutOfMemoryError("CUDA out of memory")))
        self.assertEqual(job.status, ERROR)
        self.assertIn("--offload group", job.error["message"])

    def test_out_of_memory_with_the_stream_is_tried_again_without(self):
        self.engine.placed = "group"
        good = FakePipe()
        loads = []

        def load():
            loads.append(self.engine.stream)
            self.engine._pipe = good

        self.engine._load = load
        job = self.run_job(FakePipe(fail=RuntimeError("CUDA error: out of memory")))
        self.assertEqual((job.status, loads, self.engine.stream), (DONE, [False], False))
        self.assertEqual(len(good.calls), 1)
        # Without the stream there is nothing plainer to fall back to.
        job = self.run_job(FakePipe(fail=torch.OutOfMemoryError("CUDA out of memory")))
        self.assertEqual((job.status, loads), (ERROR, [False]))

    def test_a_card_error_drops_the_model_and_says_what_to_do(self):
        job = self.run_job(FakePipe(fail=RuntimeError("CUDA error: shared object initialization failed\nSearch for")))
        self.assertEqual(job.status, ERROR)
        self.assertIn("shared object initialization failed", job.error["message"])
        self.assertIn("start it again", job.error["message"])
        self.assertNotIn("Search for", job.error["message"])
        # The model is dropped, so the next image loads it afresh.
        self.assertEqual((self.engine._pipe, self.engine.state), (None, "cold"))

    def test_no_load_when_windows_is_short_of_memory(self):
        real = engine_cuda._windows_commit_free_gb
        self.engine._weights_gb = lambda: 11.7
        try:
            engine_cuda._windows_commit_free_gb = lambda: 1.2
            with self.assertRaisesRegex(RuntimeError, "1.2 GB can still be promised"):
                self.engine._check_memory()
            engine_cuda._windows_commit_free_gb = lambda: 20.0
            self.engine._check_memory()
            # Not Windows: nothing to check.
            engine_cuda._windows_commit_free_gb = lambda: None
            self.engine._check_memory()
        finally:
            engine_cuda._windows_commit_free_gb = real

    def test_sizes_this_engine_has(self):
        with self.assertRaises(ValueError):
            CudaEngine(JobQueue(), model="flux2-klein-9b", quantize=8)
        with self.assertRaises(ValueError):
            CudaEngine(JobQueue(), model="flux2-klein-4b", quantize=4)
        self.assertEqual(main(["--engine", "diffusers", "-q", "8"]), 2)


if __name__ == "__main__":
    unittest.main()
