# Cloned voices for the NEON Worker (Cloudflare Containers): Chatterbox, the
# open-source engine the Cleo and Patrick clones were ear-approved on
# (chatterbox-tts 0.1.7, Dec 5 2026). CPU only: Cloudflare Containers have no
# GPU. The model weights are baked into the image so a cold start doesn't
# download them.
#
# The weights (3.2 GB) are cut into ~360 MB pieces, each its own image layer:
# the Cloudflare registry timed out on one 3.2 GB layer. server.py joins them
# back on first use.
FROM python:3.11-slim AS weights
RUN pip install --no-cache-dir huggingface_hub==0.27.1
RUN python -c "from huggingface_hub import hf_hub_download as d; [d('ResembleAI/chatterbox', f, local_dir='/w') for f in ['ve.safetensors','t3_cfg.safetensors','s3gen.safetensors','tokenizer.json','conds.pt']]"
RUN cd /w && split -n 6 -d t3_cfg.safetensors t3_cfg.part. && split -n 3 -d s3gen.safetensors s3gen.part. \
 && rm t3_cfg.safetensors s3gen.safetensors && ls -la /w

FROM python:3.11-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg libsndfile1 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV PIP_NO_CACHE_DIR=1 PYTHONUNBUFFERED=1 HF_HOME=/models HF_HUB_DISABLE_TELEMETRY=1

# CPU builds of torch (the default wheels bring ~4 GB of CUDA).
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch==2.6.0 torchaudio==2.6.0
RUN pip install chatterbox-tts==0.1.7 fastapi==0.115.6 uvicorn==0.34.0 python-multipart==0.0.20

ENV CHATTERBOX_DIR=/models/chatterbox HF_HUB_OFFLINE=1
COPY --from=weights /w/ve.safetensors /w/tokenizer.json /w/conds.pt /models/chatterbox/
COPY --from=weights /w/s3gen.part.00 /models/chatterbox/
COPY --from=weights /w/s3gen.part.01 /models/chatterbox/
COPY --from=weights /w/s3gen.part.02 /models/chatterbox/
COPY --from=weights /w/t3_cfg.part.00 /models/chatterbox/
COPY --from=weights /w/t3_cfg.part.01 /models/chatterbox/
COPY --from=weights /w/t3_cfg.part.02 /models/chatterbox/
COPY --from=weights /w/t3_cfg.part.03 /models/chatterbox/
COPY --from=weights /w/t3_cfg.part.04 /models/chatterbox/
COPY --from=weights /w/t3_cfg.part.05 /models/chatterbox/

COPY server.py .
EXPOSE 8080
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8080", "--workers", "1"]
