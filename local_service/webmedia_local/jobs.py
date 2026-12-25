"""The queue of image requests: one runs at a time, the rest wait in order.

Nothing here touches the model, so it can be tested without one. The engine
(see engine.py) takes jobs from the queue on its own thread; the HTTP handlers
add jobs, read their state and cancel them from theirs.
"""

from __future__ import annotations

import threading
import time
import uuid
from collections import deque
from dataclasses import dataclass, field

QUEUED = "queued"
RUNNING = "running"
DONE = "done"
ERROR = "error"
CANCELLED = "cancelled"

#: States a job does not leave.
FINISHED = (DONE, ERROR, CANCELLED)


class Rejected(Exception):
    """A request the service will not take, with the HTTP status and a message a person can act on."""

    def __init__(self, status: int, kind: str, message: str):
        super().__init__(message)
        self.status = status
        self.kind = kind
        self.message = message


@dataclass
class ImageRequest:
    """One image to make, already checked (see validate.py)."""

    model: str
    prompt: str
    width: int
    height: int
    steps: int
    seed: int
    format: str
    #: Reference images as encoded bytes (PNG or JPEG), in the order the prompt names them.
    images: list[bytes] = field(default_factory=list)


@dataclass
class Job:
    id: str
    request: ImageRequest
    status: str = QUEUED
    #: What the engine is doing: loading, encoding, denoising or decoding.
    phase: str | None = None
    step: int = 0
    steps: int = 0
    error: dict | None = None
    #: The finished image, encoded.
    data: bytes | None = None
    mime: str | None = None
    created: float = field(default_factory=time.monotonic)
    started: float | None = None
    finished: float | None = None
    #: When a client last asked about the job: one nobody asks about is dropped.
    seen: float = field(default_factory=time.monotonic)
    cancel: bool = False


class JobQueue:
    """Jobs by id, a waiting line, and a condition that wakes anyone waiting for a change."""

    def __init__(self, max_waiting: int = 16, keep_seconds: float = 900, orphan_seconds: float = 120):
        self.max_waiting = max_waiting
        self.keep_seconds = keep_seconds
        #: A waiting or running job nobody has asked about for this long is cancelled (0: never).
        self.orphan_seconds = orphan_seconds
        self.changed = threading.Condition()
        self._jobs: dict[str, Job] = {}
        self._waiting: deque[str] = deque()
        self._running: str | None = None
        #: How long the last finished image took, for the app's estimate.
        self.last_seconds: float | None = None

    # ---- the HTTP side -------------------------------------------------

    def add(self, request: ImageRequest) -> Job:
        with self.changed:
            self._forget_old()
            if len(self._waiting) >= self.max_waiting:
                raise Rejected(429, "server", "The local service has too many images waiting. Try again when some are done.")
            job = Job(id=uuid.uuid4().hex, request=request, steps=request.steps)
            self._jobs[job.id] = job
            self._waiting.append(job.id)
            self.changed.notify_all()
            return job

    def get(self, job_id: str) -> Job | None:
        with self.changed:
            job = self._jobs.get(job_id)
            if job:
                job.seen = time.monotonic()
            return job

    def view(self, job: Job) -> dict:
        """What a client is told about a job."""
        with self.changed:
            out: dict = {"id": job.id, "status": job.status, "steps": job.steps, "step": job.step}
            if job.status == QUEUED:
                # 0 is next in line; the running job is not counted.
                out["position"] = self._waiting.index(job.id) if job.id in self._waiting else 0
            if job.phase and job.status == RUNNING:
                out["phase"] = job.phase
            if job.status == DONE:
                out["seed"] = job.request.seed
                out["width"] = job.request.width
                out["height"] = job.request.height
                out["mime"] = job.mime
                out["file"] = f"/v1/images/{job.id}/file"
            if job.error:
                out["error"] = job.error
            if job.started is not None:
                out["seconds"] = round((job.finished or time.monotonic()) - job.started, 1)
            return out

    def signature(self, job: Job) -> tuple:
        with self.changed:
            position = self._waiting.index(job.id) if job.id in self._waiting else -1
            return (job.status, job.phase, job.step, position)

    def wait_change(self, job: Job, seen: tuple, timeout: float) -> None:
        """Returns when the job looks different from `seen`, or after `timeout` seconds."""
        deadline = time.monotonic() + timeout
        with self.changed:
            while self.signature(job) == seen and job.status not in FINISHED:
                left = deadline - time.monotonic()
                if left <= 0:
                    return
                self.changed.wait(left)
                job.seen = time.monotonic()

    def cancel(self, job: Job) -> None:
        """Stops a job: at once while it waits, at the next step while it runs."""
        with self.changed:
            if job.status in FINISHED:
                return
            job.cancel = True
            if job.status == QUEUED:
                if job.id in self._waiting:
                    self._waiting.remove(job.id)
                self._finish(job, CANCELLED)
            self.changed.notify_all()

    def counts(self) -> dict:
        with self.changed:
            return {"running": 1 if self._running else 0, "waiting": len(self._waiting)}

    # ---- the engine side -----------------------------------------------

    def take(self, timeout: float | None) -> Job | None:
        """The next job to run, marked running; None when none came within `timeout`."""
        deadline = None if timeout is None else time.monotonic() + timeout
        with self.changed:
            while True:
                while self._waiting:
                    job = self._jobs[self._waiting.popleft()]
                    if self.orphaned(job):
                        job.cancel = True
                        self._finish(job, CANCELLED)
                        continue
                    job.status = RUNNING
                    job.started = time.monotonic()
                    self._running = job.id
                    self.changed.notify_all()
                    return job
                left = None if deadline is None else deadline - time.monotonic()
                if left is not None and left <= 0:
                    return None
                self.changed.wait(left)

    def orphaned(self, job: Job) -> bool:
        return self.orphan_seconds > 0 and time.monotonic() - job.seen > self.orphan_seconds

    def progress(self, job: Job, phase: str, step: int | None = None) -> None:
        with self.changed:
            job.phase = phase
            if step is not None:
                job.step = step
            self.changed.notify_all()

    def succeed(self, job: Job, data: bytes, mime: str) -> None:
        with self.changed:
            job.data = data
            job.mime = mime
            job.step = job.steps
            self._finish(job, DONE)
            if job.started is not None and job.finished is not None:
                self.last_seconds = round(job.finished - job.started, 1)

    def fail(self, job: Job, kind: str, message: str) -> None:
        with self.changed:
            job.error = {"kind": kind, "message": message}
            self._finish(job, ERROR)

    def cancelled(self, job: Job) -> None:
        with self.changed:
            self._finish(job, CANCELLED)

    # ---- inside --------------------------------------------------------

    def _finish(self, job: Job, status: str) -> None:
        job.status = status
        job.phase = None
        job.finished = time.monotonic()
        # The references are not needed again: free them now, they can be large.
        job.request.images = []
        if self._running == job.id:
            self._running = None
        self.changed.notify_all()

    def _forget_old(self) -> None:
        now = time.monotonic()
        for job_id in [
            job_id
            for job_id, job in self._jobs.items()
            if job.status in FINISHED and job.finished is not None and now - job.finished > self.keep_seconds
        ]:
            del self._jobs[job_id]
