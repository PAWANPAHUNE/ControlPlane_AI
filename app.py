"""
Hugging Face Space entry point - Gradio SDK on ZeroGPU hardware.

Why this file exists next to start.py: Hugging Face no longer lets free accounts
create Docker Spaces (HTTP 402), but a free personal account in good standing may
host two Gradio Spaces on ZeroGPU hardware. This serves the very same FastAPI
service as start.py (the Vercel site talks to /api/...), plus a one-screen Gradio
status page at "/" so the Space's own tab shows something. The pipeline never
touches the GPU; ZeroGPU is used for its 16 GB of RAM.

A Gradio Space has no image build step, so unlike the Docker image the models are
downloaded on first boot (Hugging Face's own network, a minute or two) while the
status page says "waking".
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

# ZeroGPU: the `spaces` helper must be imported before torch (it patches torch's
# CUDA entry points at import). It is effect-free anywhere else (Docker, laptop).
try:
    import spaces  # noqa: F401
except ImportError:  # not installed locally
    spaces = None  # type: ignore[assignment]

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))

for _k, _v in {
    "HF_HUB_DISABLE_TELEMETRY": "1",
    "TOKENIZERS_PARALLELISM": "false",
    "ANONYMIZED_TELEMETRY": "False",
    "LITELLM_LOCAL_MODEL_COST_MAP": "True",
    "CP_DETOXIFY_ALLOW_DOWNLOAD": "1",       # no build step: fetch the checkpoint at boot
}.items():
    os.environ.setdefault(_k, _v)
for _k in ("HF_HUB_OFFLINE", "TRANSFORMERS_OFFLINE"):   # models are not pre-baked here
    os.environ.pop(_k, None)

# Hugging Face proxies a Gradio Space on GRADIO_SERVER_PORT (7860). The ZeroGPU
# runtime ALSO exports PORT=7861 and keeps that port for itself, so PORT must be
# ignored here (binding it fails with "address already in use").
PORT = int(os.getenv("GRADIO_SERVER_PORT") or 7860)

from controlplane.app import warm  # noqa: E402

warm.start()

import gradio as gr  # noqa: E402

from controlplane.api.server import app as api  # noqa: E402


def gpu_probe(text: str = "ping") -> str:
    """ZeroGPU refuses to run a Space with "No @spaces.GPU function detected during
    startup", so one GPU-decorated function is registered and wired to the page.
    The pipeline itself never calls it and runs entirely on the CPU."""
    return f"{text}: ok"


if spaces is not None:
    gpu_probe = spaces.GPU(duration=5)(gpu_probe)


def _status_text() -> str:
    s = warm.status()
    if s.get("done"):
        head = "**Status: ready.**"
    else:
        head = f"**Status: waking** - {s.get('step')} ({s.get('steps_done')}/{s.get('steps_total')} steps)."
    errs = s.get("errors") or []
    tail = ("\n\nWarm-up errors:\n" + "\n".join(f"- {e}" for e in errs)) if errs else ""
    return f"{head}{tail}"


with gr.Blocks(title="ControlPlane.ai API") as demo:
    gr.Markdown(
        "# ControlPlane.ai - pipeline API\n"
        "This Space runs the governance pipeline as a private API for the ControlPlane.ai "
        "website; sign in there. `GET /api/health` is the only public endpoint."
    )
    status = gr.Markdown(_status_text())
    demo.load(_status_text, outputs=status)
    with gr.Row():
        probe_btn = gr.Button("GPU probe (not used by the pipeline)", size="sm", variant="secondary")
        probe_out = gr.Textbox(label="probe", interactive=False, scale=2)
    probe_btn.click(gpu_probe, inputs=None, outputs=probe_out)

app = gr.mount_gradio_app(api, demo, path="/")

if __name__ == "__main__":
    import uvicorn

    port = PORT
    if not os.getenv("BACKEND_SECRET", "").strip():
        print("[start] WARNING: BACKEND_SECRET is not set - every API call will be rejected (503).", flush=True)
    print(f"[start] serving API on :{port}  (allowed origins: {os.getenv('ALLOWED_ORIGINS', '') or '-'})", flush=True)
    uvicorn.run(app, host="0.0.0.0", port=port, workers=1, log_level="info", access_log=False,
                timeout_keep_alive=75)
