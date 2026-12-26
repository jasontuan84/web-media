# WebMedia local service

Runs an image model that is installed on this computer and offers it to the
WebMedia app as one more service to make images with, beside fal.ai, OpenRouter
and Google Gemini. The model is **FLUX.2 Klein 9B**, run with
[mflux](https://github.com/filipstrand/mflux) on a Mac with Apple Silicon (MLX),
and with [diffusers](https://github.com/huggingface/diffusers) on Windows or
Linux with an NVIDIA graphics card (CUDA).

- Free: nothing is billed, there is no account and no key.
- Private: the prompt and the images go from the browser to this service over
  loopback (`127.0.0.1`) and nowhere else. The service never calls out, not
  even to Hugging Face.
- Text to image, and editing with up to four reference images.

It is a separate program from the app. The app stays a static site with no
server of its own; this service only makes images, on the computer it runs on.

## What it needs

On a Mac:

- A Mac with Apple Silicon. About **17 GB of memory** is taken while the 8-bit
  9B model is loaded, so 32 GB of RAM in practice. With other heavy programs
  open the Mac starts swapping and an image takes many times longer.
- [uv](https://docs.astral.sh/uv/), which installs Python and the service's
  one dependency (mflux) on the first start.
- The model's weights in the Hugging Face cache. If you have run
  `mflux-generate-flux2 --model flux2-klein-9b -q 8 …` before, they are there
  already (`~/.cache/huggingface/hub/models--mflux-community--flux2-klein-9b-mflux-q8`,
  about 17 GB on disk). The service does not download anything unless it is
  started with `--allow-download`.

On Windows (run on Windows 11 with a 6 GB RTX 3060 Laptop GPU and 24 GB of
memory) or Linux (the same engine, not run there):

- An NVIDIA graphics card with a current driver. 6 GB of VRAM is enough: the
  weights stay in the computer's memory and go to the card layer by layer.
- [uv](https://docs.astral.sh/uv/), which installs Python, PyTorch with CUDA,
  diffusers and SDNQ on the first start (about 3 GB).
- The 4-bit weights in the Hugging Face cache, 12.6 GB, downloaded once with
  `uv run hf download Disty0/FLUX.2-klein-9B-SDNQ-4bit-dynamic-svd-r32` in
  this folder.

Installing the model itself, step by step on macOS, Windows and Linux, with
what to expect of each, is in
[`docs/local-model-flux2-klein-9b.md`](../docs/local-model-flux2-klein-9b.md).

FLUX.2 Klein 9B is published under Black Forest Labs' non-commercial licence.
Read it before using the images in paid work.

## Start it

```sh
./local_service/run.sh                # macOS, Linux
.\local_service\run-windows.cmd       # Windows
```

The first start takes a moment while uv sets up the environment. Then:

```
WebMedia local service 0.2.0 on http://127.0.0.1:8765
Serving flux2-klein-9b. In WebMedia: Settings, AI Connect, Local.
```

Leave it running while you make images, and stop it with Ctrl+C.

In the app, open **Settings → AI Connect → Local**, keep the address
`http://127.0.0.1:8765` and press **Save and test**. "Local" can then be picked
as the service of any AI image tool, or as the default, and its model list
shows FLUX.2 Klein 9B.

The model is loaded into memory by the first image, which takes a minute or
two on a Mac and about 20 seconds on the Windows computer above, and freed
again after 15 minutes without a request.

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `--port` | `8765` | The port to listen on. |
| `--host` | `127.0.0.1` | The address to listen on. Keep it: see "Who can call it". |
| `--engine` | by computer | `mflux` (a Mac with Apple Silicon) or `diffusers` (an NVIDIA card). |
| `--model` | `flux2-klein-9b` | `flux2-klein-9b`, `flux2-klein-9b-kv` or `flux2-klein-4b`. The app lists the 9B model, the only one `diffusers` serves. |
| `-q`, `--quantize` | `8`, or `4` with `diffusers` | Bits of the weights. With `mflux`: `3`, `4`, `5`, `6`, `8` or `none`; `4` needs about half the memory. With `diffusers`: `4` or `none`. Each is its own download. |
| `--offload` | `auto` | With `diffusers`, how the model shares the card's memory with the computer's: `none`, `model` (one part at a time) or `group` (one layer at a time, for a small card). `auto` picks from the card's free memory. |
| `--origin URL` | | Another page allowed to call (repeatable). `*` allows any page. |
| `--idle-minutes` | `15` | Free the model after this long without a request. `0` keeps it loaded. |
| `--max-megapixels` | `4.2` | The largest image made (2048×2048). |
| `--preload` | off | Load the model at start, not on the first image. |
| `--allow-download` | off | Let missing weights be downloaded from Hugging Face. |
| `-v`, `--verbose` | off | Log every request. |

## Who can call it

The service listens on loopback only, so other computers cannot reach it. A
web page in a browser on this computer can, which is how the app uses it, so the
service checks who is asking:

- A request from a page is answered only when the page's origin is allowed:
  `https://web-media.tuanquynh.com`, and any page served from this computer itself
  over `http://localhost` or `http://127.0.0.1`, on any port (the app's dev and
  preview servers, which take the next free port when theirs is in use). Add
  others with `--origin`.
- A request that reached the port under another host name is refused (this
  stops DNS rebinding).
- A program on this computer that sends no `Origin` header, such as `curl`, is let
  in: it can already do anything you can.

A page served over HTTPS may call `http://127.0.0.1` and `http://localhost`,
because browsers treat loopback as secure. Chrome and Edge may ask once whether
the site may reach devices on the local network: allow it. Safari has blocked
such requests in the past; if it does, open the app from `pnpm dev`
(`http://localhost:5173`) instead.

## What the local model does not do

It makes images; it cannot read a photo into words. The tools that first read a
pose, an expression or an outfit skip that step on a local run: the app does
not send the photo to a cloud service in its place, so the photos stay on the
computer. The one exception is cutting a person out, in Photo Remix: it is a
fal.ai model, so that step sends the photo to fal.ai and needs fal.ai connected.

## The API

JSON over HTTP. Errors are `{"error": {"kind": "input" | "server" | "auth", "message": "…"}}`.

### `GET /v1/health`

```json
{
  "service": "webmedia-local",
  "version": "0.1.0",
  "models": [
    { "id": "flux2-klein-9b", "name": "FLUX.2 Klein 9B", "steps": 4, "maxImages": 4, "quantize": 8, "state": "cold" }
  ],
  "queue": { "running": 0, "waiting": 0 },
  "maxPixels": 4200000,
  "lastSeconds": null
}
```

`state` is `cold` (not in memory), `loading` or `ready`. Asking loads nothing.

### `POST /v1/images`

```json
{
  "model": "flux2-klein-9b",
  "prompt": "A red fox resting in fresh snow, soft winter light",
  "width": 1024,
  "height": 1024,
  "seed": 42,
  "steps": 4,
  "format": "png",
  "images": ["data:image/png;base64,…"]
}
```

Only `prompt` is required. Sides are rounded up to a multiple of 16. `seed` is
drawn at random when left out, and returned. `images` are reference images
(data URIs or plain base64, four at most): with any, the model edits; the
prompt names them "image 1", "image 2" in order.

The answer comes at once, `202` with the job: one image is made at a time and
the rest wait in line.

```json
{ "id": "3f0c…", "status": "queued", "position": 0, "step": 0, "steps": 4, "known": "queued--0-0" }
```

### `GET /v1/images/{id}`

The job's state: `queued` (with `position`), `running` (with `phase`:
`loading`, `encoding`, `denoising` or `decoding`, and `step` of `steps`),
`done`, `error` or `cancelled`.

Add `?wait=20&known=<the last answer's known>` and the answer is held for up to
that many seconds, until the state changes: no need to ask every second.

A job nobody asks about for two minutes is cancelled, so closing the page does
not leave the computer working. Finished jobs are forgotten after 15 minutes.

### `GET /v1/images/{id}/file`

The finished image (`image/png` or `image/jpeg`). No prompt or other metadata
is written into the file.

### `DELETE /v1/images/{id}`

Cancels: at once while the job waits, at the next denoising step while it runs.

### By hand

```sh
curl -s http://127.0.0.1:8765/v1/health
curl -s -X POST http://127.0.0.1:8765/v1/images \
  -H 'Content-Type: application/json' \
  -d '{"prompt": "A red fox in fresh snow", "width": 768, "height": 768}'
curl -s 'http://127.0.0.1:8765/v1/images/<id>?wait=30'
curl -s -o fox.png http://127.0.0.1:8765/v1/images/<id>/file
```

## How it is built

| File | What it holds |
| --- | --- |
| `webmedia_local/__main__.py` | The command line and the start-up. |
| `webmedia_local/server.py` | The HTTP routes, CORS and the origin and host checks. Python's standard library only. |
| `webmedia_local/validate.py` | Checks a request and turns it into an `ImageRequest`. |
| `webmedia_local/jobs.py` | The queue: one job runs, the rest wait; states, cancelling, forgetting. |
| `webmedia_local/engine.py` | The model on a Mac (mflux): one thread loads it, makes the images and frees it when idle. |
| `webmedia_local/engine_cuda.py` | The model on an NVIDIA card (diffusers): the same thread and queue, its own loading, drawing and freeing. |
| `tests/test_service.py` | The queue, the checks and the routes, with a stand-in for the model. |
| `tests/test_engine_cuda.py` | The NVIDIA engine around the model, with a stand-in for the pipeline. |

mflux has one class for text to image and one for editing. Both take the same
weights, so the engine loads them once and gives the second class the first
one's parts; mflux is pinned to the version this was written against. diffusers
has one pipeline for both. What the NVIDIA engine does to fit a small card is in
the install guide, under "How the two engines differ".

```sh
cd local_service
uv run python -m unittest discover -s tests
```

The app's side is `src/ai/local/client.ts`, and the model's entry (`klein-9b`)
is in `src/tools/image/ai/prompt/options.ts`.
