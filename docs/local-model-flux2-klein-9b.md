# Installing FLUX.2 Klein 9B on your own computer

How to install the image model **FLUX.2 [klein] 9B** on macOS, Windows and Linux, and how it connects to WebMedia.

Read this first: the three systems are not at the same point.

| System | Runs the model | Works with WebMedia's **Local** service |
| --- | --- | --- |
| macOS, Apple Silicon | Yes, with mflux (MLX) | **Yes.** This is what `local_service/` is built on and tested with. |
| Windows, NVIDIA GPU | Yes, with ComfyUI or diffusers | **Not yet.** `local_service/` runs on mflux, which is for Apple Silicon. |
| Linux, NVIDIA GPU | Yes, with ComfyUI or diffusers | **Not yet**, for the same reason. |

On Windows and Linux this guide gets the model installed and making images on its own. Picking it inside WebMedia needs a second engine in `local_service/` (see [What is missing on Windows and Linux](#what-is-missing-on-windows-and-linux)). Only the macOS steps were run for this guide; the Windows and Linux steps are taken from the model's and the tools' own documentation, listed under [Sources](#sources).

## Before you start, on any system

**The licence.** FLUX.2 [klein] 9B is published under Black Forest Labs' **FLUX Non-Commercial License**. Read it before using the images in paid work. The 4B model is Apache 2.0 and is the one to pick when the licence matters more than quality.

**The model is gated.** The official weights are on Hugging Face at [`black-forest-labs/FLUX.2-klein-9B`](https://huggingface.co/black-forest-labs/FLUX.2-klein-9B). You need a free Hugging Face account, and you must open that page and press **Agree** on the licence before a download from that repository works. On macOS, mflux with `-q 8` fetches a ready 8-bit build from the `mflux-community` organisation instead (`mflux-community/flux2-klein-9b-mflux-q8`); the same licence applies to it.

**What the model is.** Three parts are downloaded together: the diffusion model, its text encoder (Qwen3 8B) and the VAE. The 9B model is step-distilled: it makes an image in **4 steps** at guidance 1.0.

**How much it needs.**

| | Full precision | Quantized |
| --- | --- | --- |
| Download | about 32 GB | about 17 GB (8-bit, mflux) |
| macOS memory, one image | 20.1 GB measured by mflux | 11.6 GB measured by mflux at 8-bit; `local_service/README.md` plans for about 17 GB |
| NVIDIA VRAM | about 29 GB, per the model card | lower with the fp8 files ComfyUI uses; no official figure for 9B |

The model card says the full model "fits in ~29GB VRAM and is accessible on NVIDIA RTX 4090 and above". A 4090 has 24 GB, so in practice that means running with CPU offload or the fp8 files, both described below.

## macOS (Apple Silicon)

This is the path WebMedia's Local service uses.

### What you need

- A Mac with Apple Silicon (M1 or later). 32 GB of memory is the practical minimum for the 8-bit model next to a browser.
- About 17 GB of free disk for the 8-bit weights.
- [uv](https://docs.astral.sh/uv/), which installs Python and mflux.

### 1. Install uv

```sh
curl -LsSf https://astral.sh/uv/install.sh -o install-uv.sh
less install-uv.sh        # read it first
sh install-uv.sh
```

Or `brew install uv`. Open a new terminal afterwards.

### 2. Install mflux

```sh
uv tool install --upgrade mflux
uv tool list              # mflux and its commands are listed
```

### 3. Download the model by making one image

The first run downloads the weights into the Hugging Face cache (`~/.cache/huggingface/hub/models--mflux-community--flux2-klein-9b-mflux-q8`, about 17 GB). `-q 8` asks for the 8-bit build, the one the Local service loads by default.

```sh
mflux-generate-flux2 \
  --model flux2-klein-9b \
  -q 8 \
  --prompt "A red fox resting in fresh snow, soft winter light" \
  --steps 4 \
  --width 1024 --height 1024
```

If the download is refused, sign in first with a token from <https://huggingface.co/settings/tokens>, after agreeing to the licence on the model page:

```sh
uvx --from huggingface_hub hf auth login
```

Editing with reference images uses a second command:

```sh
mflux-generate-flux2-edit \
  --model flux2-klein-9b \
  -q 8 \
  --image-paths person.jpg glasses.jpg \
  --prompt "The person from image 1 wears the glasses from image 2" \
  --steps 4
```

### 4. Connect it to WebMedia

```sh
./local_service/run.sh
```

Then, in the app: **Settings → AI Connect → Local**, keep `http://127.0.0.1:8765`, press **Save and test**. "Local" can now be picked as the service of any AI image tool. The service loads the weights that step 3 downloaded and never downloads anything itself unless it is started with `--allow-download`. Options, the HTTP API and who may call the service are in [`local_service/README.md`](../local_service/README.md).

### What to expect on a Mac

Measured on an M4 with 32 GB, 8-bit, 4 steps:

| Picture | Time |
| --- | --- |
| 512×512, text only | about 35 s |
| 768×768, text only | about 68 s, the first one including loading the model |
| 768×768, one reference image | about 130 s |

One image is made at a time. With other heavy programs open the Mac starts swapping and an image takes many times longer: `-q 4` (`./local_service/run.sh -q 4`) needs about half the memory, as its own download.

## Windows (NVIDIA GPU)

Two ways to run the model. ComfyUI is the easier one and needs less VRAM; diffusers is a few lines of Python. Neither is reachable from WebMedia yet.

### What you need

- Windows 10 or later, x64.
- An NVIDIA GPU with a current driver. 24 GB of VRAM is comfortable with the fp8 files; there is no official lower bound for 9B, and less VRAM means more of the model is moved to system memory, which is slower.
- 32 GB of system memory or more, and about 40 GB of free disk.

### Option A: ComfyUI Desktop

1. Download and install ComfyUI Desktop from <https://www.comfy.org/download> (it supports Windows 10 or later on x64, and needs at least 4.85 GB for itself). Let it finish its first-run setup, then update it: the Klein workflows need a recent version.
2. Agree to the licence on [`black-forest-labs/FLUX.2-klein-9b-fp8`](https://huggingface.co/black-forest-labs/FLUX.2-klein-9b-fp8), then download these three files:

   | File | From | Put it in |
   | --- | --- | --- |
   | `flux-2-klein-9b-fp8.safetensors` | [black-forest-labs/FLUX.2-klein-9b-fp8](https://huggingface.co/black-forest-labs/FLUX.2-klein-9b-fp8) | `ComfyUI/models/diffusion_models/` |
   | `qwen_3_8b_fp8mixed.safetensors` | [Comfy-Org/flux2-klein-9B](https://huggingface.co/Comfy-Org/flux2-klein-9B/blob/main/split_files/text_encoders/qwen_3_8b_fp8mixed.safetensors) | `ComfyUI/models/text_encoders/` |
   | `flux2-vae.safetensors` | [Comfy-Org/flux2-dev](https://huggingface.co/Comfy-Org/flux2-dev/blob/main/split_files/vae/flux2-vae.safetensors) | `ComfyUI/models/vae/` |

   The text encoder must be the 8B one: the 4B model's encoder does not fit the 9B model.
3. In ComfyUI open **Templates**, search for "Klein", and load the FLUX.2 Klein 9B template (text to image, or image edit). Keep its default steps and CFG: for the distilled model that is 4 steps at CFG 1.
4. Press **Run**.

### Option B: Python and diffusers

In PowerShell, with [Python 3.11 or later](https://www.python.org/downloads/windows/) installed:

```powershell
py -m venv klein
klein\Scripts\Activate.ps1
pip install torch torchvision --extra-index-url https://download.pytorch.org/whl/cu130
pip install git+https://github.com/huggingface/diffusers.git transformers accelerate
pip install -U huggingface_hub
hf auth login
```

`cu130` is the CUDA build ComfyUI's install guide names at the time of writing; <https://pytorch.org/get-started/locally/> gives the one that matches your driver. Then save this as `klein.py` and run `python klein.py`:

```python
import torch
from diffusers import Flux2KleinPipeline

pipe = Flux2KleinPipeline.from_pretrained(
    "black-forest-labs/FLUX.2-klein-9B", torch_dtype=torch.bfloat16
)
pipe.enable_model_cpu_offload()  # keeps only the part at work on the GPU

image = pipe(
    prompt="A red fox resting in fresh snow, soft winter light",
    height=1024,
    width=1024,
    guidance_scale=1.0,
    num_inference_steps=4,
    generator=torch.Generator(device="cuda").manual_seed(0),
).images[0]
image.save("fox.png")
```

The first run downloads about 32 GB into `%USERPROFILE%\.cache\huggingface\hub`.

## Linux (NVIDIA GPU)

The same two ways as on Windows, with the same hardware needs: an NVIDIA GPU with a current driver, 32 GB of system memory or more, about 40 GB of free disk.

### Option A: ComfyUI

ComfyUI Desktop is offered for Linux on x64 (Ubuntu 22.04 or later is recommended) as an AppImage and a `.deb`, from <https://www.comfy.org/download>:

```sh
sudo apt install ./*.deb
# or:
chmod +x ./*.AppImage && ./*.AppImage     # on Ubuntu 24.04 first: sudo apt install libfuse2t64
```

Or install it by hand:

```sh
git clone https://github.com/Comfy-Org/ComfyUI.git
cd ComfyUI
python3 -m venv .venv && . .venv/bin/activate
pip install torch torchvision torchaudio --extra-index-url https://download.pytorch.org/whl/cu130
pip install -r requirements.txt
python main.py                            # then open http://127.0.0.1:8188
```

Then the same three files into the same three folders as in the Windows table, and the same template. From a terminal, after agreeing to the licence on the model page:

```sh
pip install -U huggingface_hub && hf auth login
hf download black-forest-labs/FLUX.2-klein-9b-fp8 flux-2-klein-9b-fp8.safetensors --local-dir models/diffusion_models
hf download Comfy-Org/flux2-klein-9B split_files/text_encoders/qwen_3_8b_fp8mixed.safetensors --local-dir /tmp/klein
hf download Comfy-Org/flux2-dev split_files/vae/flux2-vae.safetensors --local-dir /tmp/klein
mv /tmp/klein/split_files/text_encoders/qwen_3_8b_fp8mixed.safetensors models/text_encoders/
mv /tmp/klein/split_files/vae/flux2-vae.safetensors models/vae/
```

For an AMD GPU ComfyUI's guide installs PyTorch from the ROCm index instead (`--index-url https://download.pytorch.org/whl/rocm7.2`). That path was not looked into for this guide.

### Option B: Python and diffusers

```sh
python3 -m venv klein && . klein/bin/activate
pip install torch torchvision --extra-index-url https://download.pytorch.org/whl/cu130
pip install git+https://github.com/huggingface/diffusers.git transformers accelerate
pip install -U huggingface_hub && hf auth login
python klein.py        # the script from the Windows section, unchanged
```

The weights go to `~/.cache/huggingface/hub`.

## What is missing on Windows and Linux

WebMedia talks to its Local service over a small HTTP API (`GET /v1/health`, `POST /v1/images` and the job routes, in [`local_service/README.md`](../local_service/README.md)). The service itself is plain Python and would run anywhere; only one file is tied to the Mac: `local_service/webmedia_local/engine.py`, which loads the model with mflux (MLX).

To use the model from WebMedia on Windows or Linux, that file needs a second engine that does the same three things with diffusers on CUDA: load `Flux2KleinPipeline` once, make one image at a time from the queue while reporting each step, and free the memory when idle. The queue, the HTTP routes, the origin checks and the app's side would stay as they are. This has not been built.

ComfyUI has an HTTP API of its own, but it takes a whole workflow graph, not a prompt, and the app does not speak it.

## Troubleshooting

| What happens | Why, and what to do |
| --- | --- |
| The download answers 401 or 403 | The licence was not agreed to on the model's Hugging Face page, or the terminal is not signed in (`hf auth login`). |
| The app says it could not reach the local service | The service is not running, or the browser was not allowed to reach the local network. In Safari, open the app from `pnpm dev` (`http://localhost:5173`). |
| The service says the weights are not on this Mac | Step 3 of the macOS section was run with another `-q` than the service uses. Run it with `-q 8`, or start the service with the same `-q`. |
| An image takes many minutes on a Mac | The Mac is out of memory and swapping. Close other heavy apps, or use `-q 4`. |
| "CUDA out of memory" with diffusers | Keep `enable_model_cpu_offload()`, close other programs using the GPU, lower the picture size, or use ComfyUI with the fp8 files. |
| ComfyUI reports mismatched matrix shapes | The text encoder is the 4B model's. The 9B model needs `qwen_3_8b_fp8mixed.safetensors`. |

## Sources

- Model card, licence, VRAM figure and the diffusers example: <https://huggingface.co/black-forest-labs/FLUX.2-klein-9B>
- ComfyUI's Klein tutorial (file names and folders): <https://docs.comfy.org/tutorials/flux/flux-2-klein>
- ComfyUI install guides: <https://docs.comfy.org/installation/desktop/windows> and <https://docs.comfy.org/installation/manual_install>
- mflux (install, commands, measured memory): <https://github.com/filipstrand/mflux>
- The Mac timings and the Local service: measured in this project, see [`local_service/README.md`](../local_service/README.md)
