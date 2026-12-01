#!/usr/bin/env python3
"""NEON local renderer (Kokoro ONNX). Renders a directory of segment texts to one stitched mp3.

Usage:
  render_segments.py --segdir DIR --out OUT.mp3 [--config voices-local.json] [--assign "STERLING:1-6,9;DEE:7-8"]

Segment speakers come from (first match wins):
  1. segments.json in the segdir: [{"file": "seg01.txt", "speaker": "STERLING"}, ...]
  2. --assign SPEAKER:seglist;SPEAKER:seglist  (seg numbers as in segNN.txt)
Voice/speed per speaker come from the config JSON: {"SPEAKER": {"voice": "am_x", "speed": 1.0}}.
Prints per-segment lines plus TOTAL duration_s / words / WPM / OUT. Exits nonzero on any failure.

Phrase cache (added 2026-11-05): any segment whose EXACT text (plus voice+speed) has been
rendered before is served from ~/neon/kokoro/cache/phrases/ instead of re-synthesized ---
built for the standing catchphrases (NEON bumpers, the disclaimer, Meme Stock Watch's intro,
the sign-off) that repeat byte-for-byte every episode. A single-character change is a cache
miss by design, so paraphrasing a "bank" line silently falls back to a fresh render rather
than serving stale audio. Disable with --no-cache.
"""
import argparse, glob, hashlib, json, os, re, sys, time
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

BASE = os.path.dirname(os.path.abspath(__file__))
SR = 24000
GAP_S = 0.35
DEFAULT_CACHE_DIR = os.path.expanduser("~/neon/kokoro/cache/phrases")

def fail(msg):
    print("RENDER FAILED:", msg, file=sys.stderr)
    sys.exit(1)

def cache_key(voice, speed, text):
    h = hashlib.sha256(f"{voice}|{speed}|{text}".encode("utf-8")).hexdigest()
    return h

def cache_load(cache_dir, key):
    p = os.path.join(cache_dir, key + ".npy")
    if os.path.isfile(p) and os.path.getsize(p) > 0:
        try:
            return np.load(p)
        except Exception:
            return None
    return None

def cache_save(cache_dir, key, samples, meta):
    os.makedirs(cache_dir, exist_ok=True)
    np.save(os.path.join(cache_dir, key + ".npy"), samples)
    meta_path = os.path.join(cache_dir, key + ".json")
    if not os.path.isfile(meta_path):
        json.dump(meta, open(meta_path, "w"), indent=2)

def parse_assign(s):
    m = {}
    for part in s.split(";"):
        part = part.strip()
        if not part:
            continue
        speaker, segs = part.split(":", 1)
        for tok in segs.split(","):
            tok = tok.strip()
            if "-" in tok:
                a, b = tok.split("-", 1)
                for n in range(int(a), int(b) + 1):
                    m[n] = speaker.strip()
            else:
                m[int(tok)] = speaker.strip()
    return m

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--segdir", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--config", default=os.path.join(BASE, "voices-local.json"))
    ap.add_argument("--model", default=os.path.join(BASE, "kokoro-v1.0.onnx"))
    ap.add_argument("--voices", default=os.path.join(BASE, "voices-v1.0.bin"))
    ap.add_argument("--assign", default=None)
    ap.add_argument("--cache-dir", default=DEFAULT_CACHE_DIR, help="phrase cache dir (see module docstring)")
    ap.add_argument("--no-cache", action="store_true", help="disable the phrase cache entirely")
    args = ap.parse_args()

    if not os.path.isdir(args.segdir):
        fail(f"segdir not found: {args.segdir}")
    for f in (args.config, args.model, args.voices):
        if not os.path.isfile(f) or os.path.getsize(f) == 0:
            fail(f"missing/empty file: {f}")
    cfg = json.load(open(args.config))

    plan = []  # (path, speaker)
    manifest = os.path.join(args.segdir, "segments.json")
    if os.path.isfile(manifest):
        for entry in json.load(open(manifest)):
            plan.append((os.path.join(args.segdir, entry["file"]), entry["speaker"],
                         entry.get("audio")))
    else:
        files = sorted(glob.glob(os.path.join(args.segdir, "seg*.txt")))
        if not files:
            fail(f"no seg*.txt and no segments.json in {args.segdir}")
        assign = parse_assign(args.assign) if args.assign else {}
        for path in files:
            n = int(re.search(r"seg(\d+)", os.path.basename(path)).group(1))
            if n not in assign:
                fail(f"no speaker for segment {n}: provide segments.json or --assign")
            plan.append((path, assign[n], None))
    if not plan:
        fail("empty segment plan")

    kokoro = Kokoro(args.model, args.voices)
    gap = np.zeros(int(SR * GAP_S), dtype=np.float32)
    parts, total_words = [], 0
    cache_hits, cache_misses = 0, 0
    for path, speaker, audio_path in plan:
        if speaker not in cfg:
            fail(f"speaker {speaker} not in config {args.config}")
        if speaker == "STERLING" and not audio_path:
            fail(f"STERLING segment {os.path.basename(path)} has no pre-rendered handoff audio; refusing to render Sterling in a local voice (correct beats on-time)")
        if not os.path.isfile(path):
            fail(f"segment file missing: {path}")
        text = open(path).read().strip().replace("\n", " ")
        if not text:
            fail(f"segment text empty: {path}")
        total_words += len(text.split())
        v, speed = cfg[speaker]["voice"], float(cfg[speaker]["speed"])

        samples = None
        if audio_path:
            ap = audio_path if os.path.isabs(audio_path) else os.path.join(args.segdir, audio_path)
            if not os.path.isfile(ap) or os.path.getsize(ap) == 0:
                fail(f"pre-rendered audio missing/empty: {ap}")
            samples, asr = sf.read(ap, dtype="float32", always_2d=False)
            if asr != SR:
                fail(f"pre-rendered audio {ap} is {asr} Hz, need {SR}")
            if samples.ndim > 1:
                samples = samples.mean(axis=1)
            samples = np.asarray(samples, dtype=np.float32)
        key = cache_key(v, speed, text) if (not args.no_cache and samples is None) else None
        hit = False
        if key:
            samples = cache_load(args.cache_dir, key)
            hit = samples is not None
        if samples is None:
            samples, sr = kokoro.create(text, voice=v, speed=speed, lang="en-us")
            if samples is None or len(samples) == 0:
                fail(f"empty audio for {path}")
            samples = np.asarray(samples, dtype=np.float32)
            if key:
                cache_save(args.cache_dir, key, samples, {
                    "speaker": speaker, "voice": v, "speed": speed,
                    "text_preview": text[:120], "chars": len(text),
                    "cached_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
                })
        if hit:
            cache_hits += 1
        else:
            cache_misses += 1
        parts.append(samples)
        parts.append(gap)
        print("seg", os.path.basename(path), speaker, v, "speed", speed,
              "chars", len(text), "audio_s", round(len(samples) / SR, 1),
              "cache", "live" if audio_path else ("HIT" if hit else "miss"), flush=True)

    audio = np.concatenate(parts)
    if len(audio) == 0:
        fail("stitched audio is empty")
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    sf.write(args.out, audio, SR)
    if not os.path.isfile(args.out) or os.path.getsize(args.out) == 0:
        fail(f"output missing/empty: {args.out}")
    dur = len(audio) / SR
    wpm = total_words / (dur / 60)
    print("TOTAL duration_s", round(dur, 1), "words", total_words, "WPM", round(wpm, 1))
    print("CACHE hits", cache_hits, "misses", cache_misses)
    print("OUT", args.out, os.path.getsize(args.out))

if __name__ == "__main__":
    main()
