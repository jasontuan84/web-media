# Installing FLUX.2 Klein 9B on your own computer

How to install the image model **FLUX.2 [klein] 9B** on macOS, Windows and Linux, and how it connects to WebMedia.

Read this first: the three systems are not at the same point.

| System | Runs the model | Works with WebMedia's **Local** service |
| --- | --- | --- |
| macOS, Apple Silicon | Yes, with mflux (MLX) | **Yes.** Built and tested on a Mac. |
| Windows, NVIDIA GPU | Yes, with diffusers (CUDA) | **Yes.** Built and tested on Windows 11 with an RTX 3060 Laptop GPU (6 GB). |
| Linux, NVIDIA GPU | Yes, with diffusers (CUDA) | **Should, not run.** The same engine as on Windows; nobody has started it on Linux for this guide. |

The macOS and the Windows steps were run for this guide. The Linux steps, and the ComfyUI steps on both Windows and Linux, are taken from the model's and the tools' own documentation, listed under [Sources](#sources).

## Before you start, on any system

**The licence.** FLUX.2 [klein] 9B is published under Black Forest Labs' **FLUX Non-Commercial License**. Read it before using the images in paid work. The 4B model is Apache 2.0 and is the one to pick when the licence matters more than quality.

**The model is gated.** The official weights are on Hugging Face at [`black-forest-labs/FLUX.2-klein-9B`](https://huggingface.co/black-forest-labs/FLUX.2-klein-9B). You need a free Hugging Face account, and you must open that page and press **Agree** on the licence before a download from that repository works. On macOS, mflux with `-q 8` fetches a ready 8-bit build from the `mflux-community` organisation instead (`mflux-community/flux2-klein-9b-mflux-q8`). On Windows and Linux, the Local service loads a ready 4-bit build, [`Disty0/FLUX.2-klein-9B-SDNQ-4bit-dynamic-svd-r32`](https://huggingface.co/Disty0/FLUX.2-klein-9B-SDNQ-4bit-dynamic-svd-r32). Neither build asks for an account, and the same licence applies to both.

**What the model is.** Three parts are downloaded together: the diffusion model, its text encoder (Qwen3 8B) and the VAE. The 9B model is step-distilled: it makes an image in **4 steps** at guidance 1.0.

**How much it needs.**

| | Full precision | Quantized |
| --- | --- | --- |
| Download | about 32 GB | about 17 GB (8-bit, mflux); 12.6 GB (4-bit, SDNQ, for an NVIDIA card) |
| macOS memory, one image | 20.1 GB measured by mflux | 11.6 GB measured by mflux at 8-bit; `local_service/README.md` plans for about 17 GB |
| NVIDIA VRAM | about 29 GB, per the model card | 4-bit: runs on a 6 GB card, with the layers moved to the card as they work (measured below); lower with the fp8 files ComfyUI uses, no official figure |

The model card says the full model "fits in ~29GB VRAM and is accessible on NVIDIA RTX 4090 and above". A 4090 has 24 GB, so in practice that means running with CPU offload or with smaller weights, both described below.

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

Three ways to run the model. The first is the one WebMedia's Local service uses, and the one that was run for this guide. The other two run the model on its own, outside WebMedia.

### With WebMedia's Local service

The service loads a 4-bit build of the model with [diffusers](https://github.com/huggingface/diffusers) and [SDNQ](https://github.com/Disty0/sdnq), and keeps the weights in the computer's memory, sending them to the card layer by layer as they work. That is what lets a 6 GB card run a model that takes about 29 GB at full precision.

#### What you need

- Windows 10 or later, x64.
- An NVIDIA GPU with a current driver. 6 GB of VRAM is enough; a larger card is faster, because more of the model stays on it.
- 24 GB of system memory, which is what this guide ran on: the weights (12.6 GB) sit in memory while the model is loaded. Less was not tried.
- About 14 GB that Windows can still promise to programs (RAM and page file together, "Committed" in Task Manager's Performance tab) when the model is loaded. The service process went from 4 GB to 16 GB. With less, the service refuses to load and says so.
- About 20 GB of free disk: 12.6 GB for the weights, 3.2 GB for PyTorch and the other libraries, and room for uv's download cache.
- [uv](https://docs.astral.sh/uv/), which installs Python and the libraries. No Python needs to be installed first.
- The project folder (`git clone`, or a copy of it).

#### 1. Install uv

In PowerShell:

```powershell
winget install --id=astral-sh.uv -e
```

Open a new terminal afterwards and check `uv --version` answers. For this guide uv was installed another way, from the `uv-x86_64-pc-windows-msvc.zip` of its [releases page](https://github.com/astral-sh/uv/releases), checked against the `.sha256` file beside it and unpacked into `%USERPROFILE%\.local\bin`, a folder that was on `PATH` already. Either way gives the same `uv.exe`.

#### 2. Install the libraries

```powershell
cd local_service
uv sync
```

This downloads Python 3.13, PyTorch with CUDA 13.0 (`torch 2.14.1+cu130`), diffusers and SDNQ into `local_service\.venv`: about 3 GB, a few minutes on a fast line. Check the card is found:

```powershell
uv run python -c "import torch; print(torch.cuda.is_available(), torch.cuda.get_device_name(0))"
```

It must print `True` and the card's name. If it prints `False`, update the card's driver from NVIDIA first: this PyTorch is built for CUDA 13.0.

#### 3. Download the model

```powershell
uv run hf download Disty0/FLUX.2-klein-9B-SDNQ-4bit-dynamic-svd-r32
```

12.6 GB, into `%USERPROFILE%\.cache\huggingface\hub`. This build is not gated: no account and no token are needed. The licence is the same non-commercial one.

#### 4. Start the service

```powershell
.\run-windows.cmd
```

(from the project folder: `.\local_service\run-windows.cmd`). It answers:

```
WebMedia local service 0.2.0 on http://127.0.0.1:8765
Serving flux2-klein-9b. In WebMedia: Settings, AI Connect, Local.
```

Leave the window open while you make images, and stop it with Ctrl+C. The script is not called `run.cmd` on purpose: nvm for Windows puts a `run.cmd` of its own on `PATH`.

#### 5. Connect it to WebMedia

In the app: **Settings → AI Connect → Local**, keep `http://127.0.0.1:8765`, press **Save and test**. "Local" can now be picked as the service of any AI image tool.

This works from the hosted app (`https://web-media.tuanquynh.com`) and from `pnpm dev`: the service lets both call it, and nothing else on the network can reach it. Chrome and Edge may ask once whether the site may reach devices on the local network: allow it.

#### What to expect on Windows

Measured on Windows 11 with an RTX 3060 Laptop GPU (6 GB, about 5 GB of it free), an i7-12700H and 24 GB of memory, 4-bit, 4 steps, through the service:

| Picture | Time |
| --- | --- |
| Loading the model, before the first image | about 18 s |
| 768×768, text only | about 22 s |
| 1024×1024, text only | about 25 s |
| 1536×1536, text only | about 55 s |
| 2048×2048, text only | about 3.5 min |
| 768×768, one reference image | about 37 s |
| 1024×1024, two reference images | about 56 s |

The first image after a start is slower than the ones after it (512×512 took 37 s as the first image). One image is made at a time. The model is freed from memory after 15 minutes without a request and loaded again by the next image.

#### Options that matter on Windows

All of `local_service/README.md`'s options apply. Two are for an NVIDIA card:

| Option | What it does |
| --- | --- |
| `--offload auto` | The default. Picks from the card's free memory: `group` under 9 GB, `model` from 9 GB, `none` from 16 GB. |
| `--offload group` | One layer at a time on the card. The slowest way to move the weights and the only one that fits 6 GB. |
| `--offload model` | One part at a time on the card (text encoder, diffusion model, VAE). Not run on a card large enough for it. |
| `--offload none` | Everything on the card. Not run on a card large enough for it. |
| `-q none` | The full-precision weights from `black-forest-labs/FLUX.2-klein-9B` instead of the 4-bit ones: gated, 32 GB, and about three times the memory. Not run for this guide. |

`.\run-windows.cmd --allow-download` lets the service fetch missing weights itself, in place of step 3.

#### Keeping it running

The service is a program in a terminal window: it runs while the window is open. To start it when you sign in, put a shortcut to `local_service\run-windows.cmd` in the Startup folder (press Win+R, type `shell:startup`). This was not run for this guide. While idle the service holds no model in memory and uses no GPU.

To update: `git pull` in the project folder and start the service again. `uv run` installs what changed. To remove everything: delete `local_service\.venv` and `%USERPROFILE%\.cache\huggingface\hub\models--Disty0--FLUX.2-klein-9B-SDNQ-4bit-dynamic-svd-r32`.

### Without WebMedia, option A: ComfyUI Desktop

Not run for this guide.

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

### Without WebMedia, option B: Python and diffusers at full precision

Not run for this guide. The full-precision weights are 32 GB (see the memory figures at the top): the 4-bit way above is the one for a smaller computer.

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

Nothing in this section was run for this guide.

### With WebMedia's Local service

The service's NVIDIA engine is the one Windows uses, and `uv` installs the same libraries on Linux (PyTorch from the CUDA 13.0 index), so the Windows steps should carry over with these differences:

```sh
curl -LsSf https://astral.sh/uv/install.sh -o install-uv.sh
less install-uv.sh        # read it first
sh install-uv.sh
cd local_service
uv sync
uv run hf download Disty0/FLUX.2-klein-9B-SDNQ-4bit-dynamic-svd-r32
./run.sh
```

The weights go to `~/.cache/huggingface/hub`. The limit the service puts on the card's memory is for Windows only (see [How the two engines differ](#how-the-two-engines-differ)).

Outside WebMedia, the same two ways as on Windows: an NVIDIA GPU with a current driver, 32 GB of system memory or more, about 40 GB of free disk.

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

## How the two engines differ

WebMedia talks to its Local service over a small HTTP API (`GET /v1/health`, `POST /v1/images` and the job routes, in [`local_service/README.md`](../local_service/README.md)). The queue, the HTTP routes, the origin checks and the app's side are the same on every system. Only the part that runs the model differs, and the service picks it by the computer it is started on (`--engine` overrides it):

| | `engine.py` (mflux) | `engine_cuda.py` (diffusers) |
| --- | --- | --- |
| Runs on | macOS, Apple Silicon (MLX) | Windows and Linux, NVIDIA (CUDA) |
| Weights by default | 8-bit, `mflux-community/flux2-klein-9b-mflux-q8`, 17 GB | 4-bit, `Disty0/FLUX.2-klein-9B-SDNQ-4bit-dynamic-svd-r32`, 12.6 GB |
| Other sizes | `-q 3`, `4`, `5`, `6`, `none` | `-q none` |
| Models | `flux2-klein-9b`, `flux2-klein-9b-kv`, `flux2-klein-4b` | `flux2-klein-9b` |
| Where the weights sit | Unified memory | The computer's memory, sent to the card as `--offload` says |

Three things the NVIDIA engine does that were found by running it on a 6 GB card:

- **Layer by layer.** Moving a whole part of the model to the card (`--offload model`) overflowed 6 GB: a 512×512 image took 430 s. Moving one layer at a time (`--offload group`) took 20 to 30 s.
- **A limit on the card's memory.** When the card is full, Windows lends it the computer's memory, which is many times slower: a 1536×1536 image was not done after 6 minutes. The engine keeps PyTorch 0.4 GB under what was free on the card when the model was loaded, so it gives memory back instead of borrowing: the same image took 55 s.
- **A check before loading.** When Windows has promised nearly all of its memory (RAM and page file), the card's driver fails with errors that name something else: "CUDA error: shared object initialization failed" was what a run reported with 0.4 GB left to promise out of 48.9 GB. The engine measures what is left before it loads, refuses with a message that names the memory, and drops a model whose run ended in a card error instead of keeping 16 GB.
- **A fallback.** The next layer is sent to the card while the current one works, from pinned memory. Windows sometimes refuses to pin more ("CUDA error: out of memory" from `cuMemHostAlloc`). On that, or any other error from the card, the engine loads the model again without that, which was 15 to 60% slower per step in the measurements here (the smaller the picture, the larger the difference), and makes the image.

ComfyUI has an HTTP API of its own, but it takes a whole workflow graph, not a prompt, and the app does not speak it.

## Troubleshooting

| What happens | Why, and what to do |
| --- | --- |
| The download answers 401 or 403 | The licence was not agreed to on the model's Hugging Face page, or the terminal is not signed in (`hf auth login`). |
| The app says it could not reach the local service | The service is not running, or the browser was not allowed to reach the local network. In Safari, open the app from `pnpm dev` (`http://localhost:5173`). |
| The service says the weights are not on this Mac | Step 3 of the macOS section was run with another `-q` than the service uses. Run it with `-q 8`, or start the service with the same `-q`. |
| The service says the weights are not on this computer (Windows, Linux) | Step 3 of the Windows section was not run, or stopped early. Run it again: it picks up where it stopped. |
| `run.cmd` starts something else on Windows | nvm for Windows has a `run.cmd` on `PATH`. The service's script is `run-windows.cmd`: start it as `.\run-windows.cmd`. |
| "Windows is nearly out of memory for programs", or "CUDA error: shared object initialization failed" | Windows has promised nearly all of its RAM and page file. Task Manager, Performance, Memory shows it as "Committed". Close programs that use a lot of memory (a browser with many tabs, an editor, a game), or restart the computer, then stop the service and start it again: after such an error the running service does not recover on its own. |
| An image takes many minutes on Windows | Another program took the card's memory after the model was loaded, so Windows is lending the card the computer's memory. Close it (a game, a browser with many tabs, ComfyUI), stop the service and start it again. `nvidia-smi` shows what uses the card. |
| The log says "loading the model again without the stream" | Windows refused to pin more memory. The image is still made, slower, and the service stays that way until it is started again. |
| An image takes many minutes on a Mac | The Mac is out of memory and swapping. Close other heavy apps, or use `-q 4`. |
| "CUDA out of memory" with the diffusers script (option B) | Keep `enable_model_cpu_offload()`, close other programs using the GPU, lower the picture size, or use ComfyUI with the fp8 files. |
| ComfyUI reports mismatched matrix shapes | The text encoder is the 4B model's. The 9B model needs `qwen_3_8b_fp8mixed.safetensors`. |

## Sources

- Model card, licence, VRAM figure and the diffusers example: <https://huggingface.co/black-forest-labs/FLUX.2-klein-9B>
- ComfyUI's Klein tutorial (file names and folders): <https://docs.comfy.org/tutorials/flux/flux-2-klein>
- ComfyUI install guides: <https://docs.comfy.org/installation/desktop/windows> and <https://docs.comfy.org/installation/manual_install>
- mflux (install, commands, measured memory): <https://github.com/filipstrand/mflux>
- The 4-bit build and how it is loaded: <https://huggingface.co/Disty0/FLUX.2-klein-9B-SDNQ-4bit-dynamic-svd-r32> and <https://github.com/Disty0/sdnq>
- The pipeline the NVIDIA engine calls, and moving a model to the card in groups: <https://huggingface.co/docs/diffusers/en/api/pipelines/flux2> and <https://huggingface.co/docs/diffusers/en/optimization/memory>
- Installing uv: <https://docs.astral.sh/uv/getting-started/installation/>
- The Mac and Windows timings and the Local service: measured in this project, see [`local_service/README.md`](../local_service/README.md)
