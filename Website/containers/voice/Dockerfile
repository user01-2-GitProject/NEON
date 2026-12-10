# Cloned voices for the NEON Worker (Cloudflare Containers): Chatterbox, the
# open-source engine the Cleo and Patrick clones were ear-approved on
# (chatterbox-tts 0.1.7, Dec 5 2026). CPU only: Cloudflare Containers have no
# GPU. The model weights are baked into the image so a cold start doesn't
# download them.
FROM python:3.11-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg libsndfile1 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV PIP_NO_CACHE_DIR=1 PYTHONUNBUFFERED=1 HF_HOME=/models HF_HUB_DISABLE_TELEMETRY=1

# CPU builds of torch (the default wheels bring ~4 GB of CUDA).
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch==2.6.0 torchaudio==2.6.0
RUN pip install chatterbox-tts==0.1.7 fastapi==0.115.6 uvicorn==0.34.0 python-multipart==0.0.20

RUN python -c "from chatterbox.tts import ChatterboxTTS; ChatterboxTTS.from_pretrained('cpu')"
ENV HF_HUB_OFFLINE=1

COPY server.py .
EXPOSE 8080
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8080", "--workers", "1"]
