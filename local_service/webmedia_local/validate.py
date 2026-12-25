"""Turns the JSON of an image request into an ImageRequest, or says what is wrong with it."""

from __future__ import annotations

import base64
import binascii
import random
import re

from .jobs import ImageRequest, Rejected

#: Sides are multiples of this many pixels (the VAE's 8 times the patch size 2).
MULTIPLE = 16
MIN_SIDE = 256
MAX_PROMPT = 4000
MAX_STEPS = 12
#: The largest reference accepted, encoded. The app scales them to 2048 px first.
MAX_IMAGE_BYTES = 24 * 1024 * 1024

_DATA_URI = re.compile(r"^data:image/[a-z0-9.+-]+;base64,(.*)$", re.IGNORECASE | re.DOTALL)


def _bad(message: str) -> Rejected:
    return Rejected(400, "input", message)


def snap(value: int) -> int:
    """A side rounded up to the next multiple of 16: the app crops the extra pixels off."""
    return -(-value // MULTIPLE) * MULTIPLE


def _int(body: dict, name: str, default: int | None = None) -> int:
    value = body.get(name, default)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or int(value) != value:
        raise _bad(f"'{name}' must be a whole number.")
    return int(value)


def _image(value: object, index: int) -> bytes:
    if not isinstance(value, str):
        raise _bad(f"Image {index + 1} must be a data URI or base64 text.")
    match = _DATA_URI.match(value)
    encoded = match.group(1) if match else value
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise _bad(f"Image {index + 1} is not valid base64.") from None
    if not data:
        raise _bad(f"Image {index + 1} is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        raise _bad(f"Image {index + 1} is larger than {MAX_IMAGE_BYTES // (1024 * 1024)} MB.")
    return data


def parse_request(
    body: object,
    *,
    models: dict[str, dict],
    max_pixels: int,
) -> ImageRequest:
    """Checks a request against what the served models take. `models` is what /v1/health lists, by id."""
    if not isinstance(body, dict):
        raise _bad("The request must be a JSON object.")

    model = body.get("model") or next(iter(models))
    if model not in models:
        raise Rejected(404, "input", f"This service does not serve '{model}'. It serves: {', '.join(models)}.")
    info = models[model]

    prompt = body.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip():
        raise _bad("A prompt is needed.")
    if len(prompt) > MAX_PROMPT:
        raise _bad(f"The prompt is longer than {MAX_PROMPT} characters.")

    width = snap(_int(body, "width", 1024))
    height = snap(_int(body, "height", 1024))
    if min(width, height) < MIN_SIDE:
        raise _bad(f"The smallest side this service makes is {MIN_SIDE} px.")
    if width * height > max_pixels:
        raise _bad(
            f"{width}x{height} is more than this service makes ({max_pixels / 1_000_000:.1f} megapixels at most). "
            "Pick a smaller size, or start the service with a higher --max-megapixels."
        )

    steps = _int(body, "steps", info["steps"])
    if not 1 <= steps <= MAX_STEPS:
        raise _bad(f"'steps' must be from 1 to {MAX_STEPS}.")

    seed = body.get("seed")
    if seed is None:
        seed = random.SystemRandom().randrange(2**31)
    else:
        seed = _int(body, "seed")
        if not 0 <= seed < 2**32:
            raise _bad("'seed' must be from 0 to 4294967295.")

    fmt = body.get("format", "png")
    if fmt not in ("png", "jpeg"):
        raise _bad("'format' must be \"png\" or \"jpeg\".")

    raw = body.get("images") or []
    if not isinstance(raw, list):
        raise _bad("'images' must be a list.")
    if len(raw) > info["maxImages"]:
        raise _bad(f"{info['name']} takes {info['maxImages']} reference images at most.")
    images = [_image(value, index) for index, value in enumerate(raw)]

    return ImageRequest(
        model=model,
        prompt=prompt.strip(),
        width=width,
        height=height,
        steps=steps,
        seed=seed,
        format=fmt,
        images=images,
    )
