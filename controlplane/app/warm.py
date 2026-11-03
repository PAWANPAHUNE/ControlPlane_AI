"""
Background warm-up, started ONCE per server process at boot (start.py) - not by
the first visitor. Embedders, the five KB indexes, spaCy, the NLI/XGBoost
classifier, the responsibility KB and the toxicity models load while visitors
are still on the sign-in page, so nobody's first question pays the ~60-90 s
cold load. Finally one real pipeline pass (isolated cache namespace) warms the
LLM connections, torch first-inference paths and the graph itself.

The Streamlit app calls `start()` too (idempotent) so `streamlit run` works
without start.py, and `status()` drives the "getting ready" screen.
"""

from __future__ import annotations

import os
import threading
import time
import traceback
from typing import Any, Callable, Dict, List, Tuple

_lock = threading.Lock()
_state: Dict[str, Any] = {"started": False, "done": False, "step": "queued", "steps_done": 0,
                          "steps_total": 0, "errors": [], "t0": None, "elapsed_s": None}

WARMUP_NS = "__warmup__"


def _steps() -> List[Tuple[str, Callable[[], Any]]]:
    def minilm():
        from controlplane.retrievers.registry import get_minilm

        get_minilm().encode(["warm"])

    def kbs():
        from controlplane.retrievers.registry import warm_all

        bad = {k: v for k, v in warm_all().items() if not v.startswith("ok")}
        if bad:
            raise RuntimeError(f"knowledge bases failed: {bad}")

    def ner():
        from controlplane.performance.entity_drift import warmup

        warmup()

    def xgb():
        from controlplane.performance.xgboost_infer import warmup

        warmup()

    def resp_kb():
        from controlplane.responsibility import get_responsibility_kb

        get_responsibility_kb()

    def tox():
        from controlplane.responsibility import get_toxicity_ensemble

        get_toxicity_ensemble().score_sync("warm up text", also="warm up query")

    def graph():
        from controlplane.graph import build_graph

        build_graph()

    def llm():
        from controlplane.config import settings
        from controlplane.llm import get_router

        get_router()
        if settings.has_any_llm() and os.getenv("CP_WARMUP_REAL", "1") == "1":
            from controlplane.app.runner import stream_run
            from controlplane.cache import get_cache

            for _ in stream_run("How do I get a refund for my order?", "warmup", cache_ns=WARMUP_NS):
                pass
            get_cache(WARMUP_NS).clear()

    return [
        ("Loading the embedding model", minilm),
        ("Loading the 5 knowledge-base indexes", kbs),
        ("Loading the entity-drift NER model", ner),
        ("Loading the hallucination classifier", xgb),
        ("Loading the responsibility knowledge base", resp_kb),
        ("Loading the toxicity models", tox),
        ("Compiling the pipeline graph", graph),
        ("Warming the LLM connections", llm),
    ]


def _run() -> None:
    steps = _steps()
    _state["steps_total"] = len(steps)
    _state["t0"] = time.time()
    print("[warmup] starting", flush=True)
    for label, fn in steps:
        _state["step"] = label
        t = time.time()
        try:
            fn()
            print(f"[warmup] ok   {label} ({time.time() - t:.1f}s)", flush=True)
        except Exception as e:  # noqa: BLE001 - a failed step must not kill the app
            _state["errors"].append(f"{label}: {type(e).__name__}: {e}")
            print(f"[warmup] FAIL {label} ({time.time() - t:.1f}s): {e}", flush=True)
            traceback.print_exc()
        _state["steps_done"] += 1
    _state["elapsed_s"] = round(time.time() - _state["t0"], 1)
    _state["step"] = "ready"
    _state["done"] = True
    print(f"[warmup] done in {_state['elapsed_s']}s", flush=True)


def start() -> None:
    if os.getenv("CP_SKIP_WARMUP", "").lower() in {"1", "true", "yes"}:
        _state.update(started=True, done=True, step="skipped")
        return
    with _lock:
        if _state["started"]:
            return
        _state["started"] = True
    threading.Thread(target=_run, name="cp-warmup", daemon=True).start()


def status() -> Dict[str, Any]:
    return dict(_state)
