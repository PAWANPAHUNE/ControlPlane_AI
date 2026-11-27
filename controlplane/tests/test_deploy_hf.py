"""deploy/deploy_hf.py helpers (pure functions; no network)."""
from __future__ import annotations

import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _mod():
    spec = importlib.util.spec_from_file_location("deploy_hf", ROOT / "deploy" / "deploy_hf.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def test_space_requirements_use_cuda_torch_and_add_spaces():
    """ZeroGPU's `spaces` helper patches torch's CUDA internals at import and
    crashes on the CPU-only wheel, so the Space must get the standard (CUDA)
    build - it still runs on CPU - plus the helper itself."""
    src = "--extra-index-url https://download.pytorch.org/whl/cpu\ntorch==2.12.1\nfastapi==0.116.1\n"
    out = _mod().space_requirements(src)
    assert "extra-index-url" not in out
    assert "torch==2.12.1" in out and "fastapi==0.116.1" in out
    # Hugging Face installs its own `spaces` (ZeroGPU client) in every ZeroGPU
    # Space build; pinning it ourselves makes pip fail with ResolutionImpossible
    assert "spaces" not in out


def test_env_precedence_matches_the_app(tmp_path):
    """controlplane/config.py loads root .env then controlplane/.env with
    override=True, so the package file wins. The deploy script must push the
    same values the app runs with; a real environment variable still wins."""
    root = tmp_path / ".env"; pkg = tmp_path / "controlplane" / ".env"
    pkg.parent.mkdir()
    root.write_text("GROQ_API_KEYS=root\nGROQ_API_KEY=rootsingle\nSMTP_USER=same\n")
    pkg.write_text("GROQ_API_KEYS=pkg\nNEO4J_URI=pkg\n")
    merged = _mod().merged_env([root, pkg], environ={"NEO4J_URI": "shell"})
    assert merged["GROQ_API_KEYS"] == "pkg"
    assert merged["GROQ_API_KEY"] == "rootsingle"
    assert merged["SMTP_USER"] == "same"
    assert merged["NEO4J_URI"] == "shell"
