"""Cloned-voice server, called only by the NEON Worker (lib/voice-clone-engine.ts).

  GET  /health                                   -> {"ok": true}
  POST /tts   multipart: text, reference (audio), exaggeration, cfg_weight,
              temperature                        -> audio/mpeg (24 kHz mono, like the free voices)

Text is split into sentences (Chatterbox speaks ~40 s per pass at most) and
the pieces are joined with a short pause. Each reference recording's voice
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
from collections import OrderedDict

import numpy as np
import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse, Response

torch.set_num_threads(max(1, os.cpu_count() or 1))

MAX_TEXT = 6000
MAX_PIECE = 260
PAUSE_SECONDS = 0.18

app = FastAPI()
_model = None
_lock = asyncio.Lock()
_conds: "OrderedDict[str, object]" = OrderedDict()


def model():
    # Imported here so the port opens quickly on a cold start; the first
    # passage pays for loading the model (~20-40 s), later ones don't.
    global _model
    if _model is None:
        from chatterbox.tts import ChatterboxTTS

        _model = ChatterboxTTS.from_pretrained("cpu")
    return _model


def pieces(text: str) -> list[str]:
    """Sentences, packed up to MAX_PIECE chars; long sentences split at commas, then words."""
    text = re.sub(r"\s+", " ", text).strip()
    sentences = re.split(r"(?<=[.!?…])\s+", text)
    out: list[str] = []
    for s in sentences:
        while len(s) > MAX_PIECE:
            cut = max(s.rfind(", ", 0, MAX_PIECE), s.rfind("; ", 0, MAX_PIECE))
            if cut < MAX_PIECE // 3:
                cut = s.rfind(" ", 0, MAX_PIECE)
            if cut <= 0:
                cut = MAX_PIECE
            out.append(s[: cut + 1].strip())
            s = s[cut + 1 :].strip()
        if not s:
            continue
        if out and len(out[-1]) + 1 + len(s) <= MAX_PIECE and not out[-1].endswith(("?", "!")):
            out[-1] = f"{out[-1]} {s}"
        else:
            out.append(s)
    return [p for p in out if re.search(r"\w", p)]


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
    pause = np.zeros(int(m.sr * PAUSE_SECONDS), dtype=np.float32)
    parts: list[np.ndarray] = []
    for p in pieces(text):
        wav = m.generate(p, exaggeration=exaggeration, cfg_weight=cfg_weight, temperature=temperature)
        parts.append(wav.squeeze(0).numpy().astype(np.float32))
        parts.append(pause)
    if not parts:
        raise HTTPException(400, "nothing to say")
    return to_mp3(np.concatenate(parts[:-1]), m.sr)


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
