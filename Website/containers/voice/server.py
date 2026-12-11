"""Cloned-voice server, called only by the NEON Worker (lib/voice-clone-engine.ts).

  GET  /health                                   -> {"ok": true}
  POST /tts   multipart: text, reference (audio), exaggeration, cfg_weight,
              temperature                        -> audio/mpeg (24 kHz mono, like the free voices)

Text is read one sentence per pass, the production method the Cleo and
Patrick clones were ear-approved with (see the constants below). Each reference recording's voice
"conditionals" are cached by content hash, so a show's host isn't
re-analysed for every passage. Chatterbox adds its inaudible Perth watermark
to everything it speaks.
"""

import asyncio
import hashlib
import os
import re
import subprocess
import tempfile
import zlib
from collections import OrderedDict

import numpy as np
import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse, Response

torch.set_num_threads(max(1, os.cpu_count() or 1))

MAX_TEXT = 6000
# The production method the Cleo and Patrick clones were ear-approved with
# (~/neon/chatterbox/render_chatterbox.py, Jimmy's rules 2026-11-14): one
# sentence per pass (never paragraphs; Patrick runs far too fast unsplit),
# fixed seeds, a retry for runaway takes, trimmed edges, 0.12 s gaps, and
# loudness normalized to -16 dBFS RMS with a -1.5 dBFS peak ceiling.
MAX_SENTENCES_PER_CHUNK = 1
MAX_WORDS_PER_CHUNK = 45
CHUNK_GAP_S = 0.12
TARGET_RMS_DBFS = -16.0
PEAK_CEILING_DBFS = -1.5

app = FastAPI()
_model = None
_lock = asyncio.Lock()
_conds: "OrderedDict[str, object]" = OrderedDict()


def weights_dir() -> str:
    """The model files, joined back from the image's pieces (see the Dockerfile)."""
    d = os.environ.get("CHATTERBOX_DIR", "/models/chatterbox")
    work = "/tmp/chatterbox"
    os.makedirs(work, exist_ok=True)
    for name in ("ve.safetensors", "tokenizer.json", "conds.pt"):
        dst = os.path.join(work, name)
        if not os.path.exists(dst):
            os.symlink(os.path.join(d, name), dst)
    for stem, out in (("t3_cfg", "t3_cfg.safetensors"), ("s3gen", "s3gen.safetensors")):
        dst = os.path.join(work, out)
        if os.path.exists(dst):
            continue
        parts = sorted(p for p in os.listdir(d) if p.startswith(stem + ".part."))
        if not parts:
            raise RuntimeError(f"model pieces for {out} are missing")
        tmp = dst + ".tmp"
        with open(tmp, "wb") as f:
            for p in parts:
                with open(os.path.join(d, p), "rb") as src:
                    while chunk := src.read(16 * 1024 * 1024):
                        f.write(chunk)
        os.replace(tmp, dst)
    return work


def model():
    # Imported here so the port opens quickly on a cold start; the first
    # passage pays for loading the model (~20-40 s), later ones don't.
    global _model
    if _model is None:
        from chatterbox.tts import ChatterboxTTS

        _model = ChatterboxTTS.from_local(weights_dir(), "cpu")
    return _model


def split_sentences(text: str) -> list[str]:
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return []
    parts = re.split(r"(?<=[.!?…])\s+(?=[A-Z0-9“\"'‘])", text)
    return [p.strip() for p in parts if p.strip()]


def pieces(text: str) -> list[str]:
    """Sentence chunks: up to MAX_SENTENCES_PER_CHUNK sentences / ~MAX_WORDS_PER_CHUNK words."""
    chunks, cur, cur_words = [], [], 0
    for s in split_sentences(text):
        w = len(s.split())
        if cur and (len(cur) >= MAX_SENTENCES_PER_CHUNK or cur_words + w > MAX_WORDS_PER_CHUNK):
            chunks.append(" ".join(cur))
            cur, cur_words = [], 0
        cur.append(s)
        cur_words += w
    if cur:
        chunks.append(" ".join(cur))
    return [c for c in chunks if re.search(r"\w", c)]


def trim_edges(x: np.ndarray, sr: int, thresh_db: float = -45.0) -> np.ndarray:
    if x.size == 0:
        return x
    peak = np.max(np.abs(x)) + 1e-12
    idx = np.where(np.abs(x) > peak * (10 ** (thresh_db / 20.0)))[0]
    if idx.size == 0:
        return x
    pad = int(0.03 * sr)
    return x[max(0, idx[0] - pad) : min(x.size, idx[-1] + pad + 1)]


def normalize(x: np.ndarray) -> np.ndarray:
    if x.size == 0:
        return x
    rms = float(np.sqrt(np.mean(x.astype(np.float64) ** 2))) + 1e-12
    y = x * ((10 ** (TARGET_RMS_DBFS / 20.0)) / rms)
    peak = float(np.max(np.abs(y))) + 1e-12
    ceiling = 10 ** (PEAK_CEILING_DBFS / 20.0)
    return y * (ceiling / peak) if peak > ceiling else y


def conditionals(m, ref: bytes, exaggeration: float):
    key = hashlib.sha256(ref).hexdigest() + f":{exaggeration:.3f}"
    if key in _conds:
        _conds.move_to_end(key)
        return _conds[key]
    with tempfile.TemporaryDirectory() as d:
        src = os.path.join(d, "ref")
        wav = os.path.join(d, "ref.wav")
        with open(src, "wb") as f:
            f.write(ref)
        # Any upload format -> clean mono wav for the model.
        subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", src, "-ac", "1", "-ar", "24000", wav], check=True, timeout=120)
        m.prepare_conditionals(wav, exaggeration=exaggeration)
    _conds[key] = m.conds
    while len(_conds) > 16:
        _conds.popitem(last=False)
    return m.conds


def to_mp3(samples: np.ndarray, sr: int) -> bytes:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2").tobytes()
    proc = subprocess.run(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", "pipe:0",
         "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "96k", "-f", "mp3", "pipe:1"],
        input=pcm, capture_output=True, check=True, timeout=300,
    )
    return proc.stdout


def render(text: str, ref: bytes, exaggeration: float, cfg_weight: float, temperature: float) -> bytes:
    m = model()
    m.conds = conditionals(m, ref, exaggeration)
    gap = np.zeros(int(CHUNK_GAP_S * m.sr), dtype=np.float32)
    out: list[np.ndarray] = []
    for chunk in pieces(text):
        words = len(chunk.split())
        audio = None
        for attempt in (0, 1):
            # Fixed seed per sentence, so the same line reads the same way.
            torch.manual_seed(zlib.crc32(chunk.encode()) + attempt)
            wav = m.generate(chunk, exaggeration=exaggeration, cfg_weight=cfg_weight, temperature=temperature)
            arr = wav.squeeze(0).detach().cpu().numpy().astype(np.float32)
            # Runaway guard: slower than ~1 word/sec is a bad take; retry once.
            if attempt == 0 and arr.size / m.sr > max(15.0, words * 1.0):
                continue
            audio = arr
            break
        if out:
            out.append(gap)
        out.append(trim_edges(audio, m.sr))
    if not out:
        raise HTTPException(400, "nothing to say")
    return to_mp3(normalize(np.concatenate(out)), m.sr)


@app.get("/health")
def health():
    return JSONResponse({"ok": True, "loaded": _model is not None})


@app.post("/tts")
async def tts(
    text: str = Form(...),
    reference: UploadFile = File(...),
    exaggeration: float = Form(0.5),
    cfg_weight: float = Form(0.5),
    temperature: float = Form(0.8),
):
    if not text.strip():
        raise HTTPException(400, "text is empty")
    if len(text) > MAX_TEXT:
        raise HTTPException(413, f"text is longer than {MAX_TEXT} characters")
    ref = await reference.read()
    if len(ref) < 1024:
        raise HTTPException(400, "reference recording is missing")
    exaggeration = min(2.0, max(0.25, exaggeration))
    cfg_weight = min(1.0, max(0.0, cfg_weight))
    temperature = min(2.0, max(0.05, temperature))
    # One model, one passage at a time; others wait their turn.
    async with _lock:
        audio = await asyncio.to_thread(render, text, ref, exaggeration, cfg_weight, temperature)
    return Response(audio, media_type="audio/mpeg")
