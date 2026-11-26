# ControlPlane.ai - production image (Hugging Face Spaces, Docker SDK, free CPU tier)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends libgomp1 ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*

# Spaces run the container as uid 1000
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    HF_HOME=/home/user/.cache/huggingface \
    TORCH_HOME=/home/user/.cache/torch \
    NLTK_DATA=/home/user/nltk_data
WORKDIR /home/user/app

# 1) dependencies (cached layer - only rebuilt when requirements change)
COPY --chown=user deploy/requirements.txt deploy/requirements.txt
RUN pip install --user -r deploy/requirements.txt

# 2) every model the app loads, baked into the image (cached layer)
COPY --chown=user deploy/prefetch_models.py deploy/prefetch_models.py
RUN python deploy/prefetch_models.py

# 3) the application + its prebuilt indexes
COPY --chown=user . .

# runtime: fully offline model loading, quiet telemetry, no file watcher
ENV HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    HF_HUB_DISABLE_TELEMETRY=1 \
    TOKENIZERS_PARALLELISM=false \
    ANONYMIZED_TELEMETRY=False \
    LITELLM_LOCAL_MODEL_COST_MAP=True \
    STREAMLIT_SERVER_FILE_WATCHER_TYPE=none \
    STREAMLIT_BROWSER_GATHER_USAGE_STATS=false \
    PORT=7860

EXPOSE 7860
HEALTHCHECK --interval=60s --timeout=10s --start-period=180s \
  CMD curl -fsS http://localhost:7860/api/health || curl -fsS http://localhost:7860/_stcore/health || exit 1
CMD ["python", "start.py"]
