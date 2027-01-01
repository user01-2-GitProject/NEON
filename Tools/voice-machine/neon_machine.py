#!/usr/bin/env python3
"""Reads NEON's episodes aloud on a computer of our own, with Kyutai's Pocket TTS.

It asks the website for one piece of text at a time, reads it, sends the audio
back and asks again. It only ever reaches out, so nothing on this computer is
opened to the internet. See README.md.

The text comes from the shows people make. It is handed to the voice model as
text and to nothing else: never to a shell, a file name or a log.
"""

import argparse
import functools
import json
import logging
import os
import re
import stat
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ASK_EVERY = 15  # seconds between questions when there is no work
LONGEST_TEXT = 5000
VOICES_READY = 4
LONGEST_ANSWER = 64 * 1024
# A voice someone gave NEON: 30 seconds of 24 kHz mono 16-bit wav at most.
DONATED = re.compile(r"donated-[0-9a-f]{32}")
LONGEST_CLIP = 44 + 30 * 24000 * 2
VOICE_NAME = re.compile(r"[A-Za-z0-9_-]{1,60}")
WORK_ID = re.compile(r"[0-9a-f]{32}")
KEY = re.compile(r"neonm_[0-9a-f]{64}")
# The format every piece of an episode has, so they join without a seam. Fixed
# words only: the sound goes in and comes out through pipes.
FFMPEG = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-f", "f32le", "-ac", "1", "-ar", "{rate}", "-i", "pipe:0",
          "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "128k", "-write_xing", "0", "-id3v2_version", "0", "-f", "mp3", "pipe:1"]


def log(message: str) -> None:
    print(message, flush=True)


class NoRedirects(urllib.request.HTTPRedirectHandler):
    """The key goes to the website and nowhere else."""

    def redirect_request(self, *args, **kwargs):
        return None


class Website:
    def __init__(self, url: str, key: str):
        parts = urllib.parse.urlsplit(url)
        here = parts.hostname in ("localhost", "127.0.0.1")
        if parts.scheme != "https" and not here:
            raise SystemExit("The website's address has to start with https://")
        self.url = f"{parts.scheme}://{parts.netloc}"
        self.key = key
        self.open = urllib.request.build_opener(NoRedirects).open

    def post(self, path: str, body: bytes, content_type: str, extra: dict | None = None, most: int = LONGEST_ANSWER) -> tuple[int, bytes]:
        headers = {"Authorization": f"Bearer {self.key}", "Content-Type": content_type, "User-Agent": "neon-machine/1", **(extra or {})}
        request = urllib.request.Request(self.url + path, data=body, headers=headers, method="POST")
        try:
            with self.open(request, timeout=60) as answer:
                return answer.status, answer.read(most + 1)
        except urllib.error.HTTPError as err:
            return err.code, b""

    def ask(self, voices: list[str]) -> tuple[int, dict | None]:
        status, body = self.post("/api/machine/next", json.dumps({"voices": voices, "copies": True}).encode(), "application/json")
        return status, checked(body, voices) if status == 200 else None

    def clip(self, work: dict) -> bytes | None:
        """The recording of a donated voice, for this piece only. Nothing when it was taken back."""
        status, body = self.post(f"/api/machine/clips/{work['id']}", b"", "application/octet-stream", {"X-Claim": work["claim"]}, LONGEST_CLIP)
        return body if status == 200 and right_clip(body) else None

    def give(self, work: dict, mp3: bytes) -> int:
        return self.post(f"/api/machine/pieces/{work['id']}", mp3, "audio/mpeg", {"X-Claim": work["claim"]})[0]


def checked(body: bytes, voices: list[str]) -> dict | None:
    """The work as the website should have sent it, or nothing."""
    try:
        work = json.loads(body)
        fine = (
            len(body) <= LONGEST_ANSWER
            and WORK_ID.fullmatch(work["id"])
            and WORK_ID.fullmatch(work["claim"])
            and isinstance(work["voice"], str)
            and (work["voice"] in voices or DONATED.fullmatch(work["voice"]))
            and isinstance(work["text"], str)
            and 0 < len(work["text"].strip()) <= LONGEST_TEXT
        )
    except (ValueError, KeyError, TypeError):
        return None
    return {k: work[k] for k in ("id", "claim", "voice", "text")} if fine else None


def right_clip(body: bytes) -> bool:
    """A plain wav exactly as the website makes them, and nothing else for a sound library to open."""
    size = len(body) - 44
    head = b"RIFF" + (size + 36).to_bytes(4, "little") + b"WAVEfmt " + bytes.fromhex("10000000 0100 0100 c05d0000 80bb0000 0200 1000") + b"data" + size.to_bytes(4, "little")
    return 0 < size <= LONGEST_CLIP - 44 and size % 2 == 0 and body[:44] == head


class PocketVoice:
    """The real voice. Its files are the ones `pocket-tts export-voice` makes."""

    def __init__(self, folder: Path, temperature: float, threads: int, config: str | None):
        import torch
        self.join = torch.cat
        from pocket_tts import TTSModel

        # Pocket TTS puts the words it reads in its warnings.
        logging.disable(logging.CRITICAL)
        torch.set_num_threads(threads)
        self.model = TTSModel.load_model(**({"config": config} if config else {}), temp=temperature)
        self.rate = self.model.sample_rate
        self.files = {f.stem: f for f in sorted(folder.glob("*.safetensors")) if VOICE_NAME.fullmatch(f.stem)}
        self.voices = list(self.files)
        # There are hundreds, so only the last few used are in memory.
        self.state = functools.lru_cache(maxsize=VOICES_READY)(lambda name: self.model.get_state_for_audio_prompt(self.files[name]))

    def read(self, voice: str, text: str, clip: bytes | None = None) -> bytes:
        # A donated voice lives in this call and nowhere else: not on the disk,
        # and not in memory for the next piece.
        state = self.copy(clip) if clip else self.state(voice)
        # The website takes no more sound than this, so stop there: some text
        # (one endless word) would otherwise keep the model going for half an hour.
        most = int((len(text) / 6 + 10) * self.rate)
        stop, parts, length = threading.Event(), [], 0
        for part in self.model.generate_audio_stream(state, text, stop=stop):
            parts.append(part)
            length += part.shape[-1]
            if length >= most:
                stop.set()
        return self.join(parts, dim=-1).detach().cpu().float().clamp(-1, 1).numpy().astype("<f4").tobytes()


    def copy(self, clip: bytes):
        import torch

        sound = torch.frombuffer(bytearray(clip[44:]), dtype=torch.int16).float().div(32768).unsqueeze(0)
        if self.rate != 24000:
            raise ValueError("donated clips are 24 kHz")
        return self.model.get_state_for_audio_prompt(sound)


class TestTone:
    """Stands in for the voice when only the line is tested: a hum as long as the words take."""

    rate = 24000

    def __init__(self, voices: list[str], speed: float):
        self.voices = voices
        self.speed = speed

    def read(self, _voice: str, text: str, _clip: bytes | None = None) -> bytes:
        import array
        import math

        seconds = len(text) / 15
        time.sleep(seconds / self.speed)
        wave = array.array("f", (0.1 * math.sin(i * 2 * math.pi * 220 / self.rate) for i in range(int(seconds * self.rate))))
        if sys.byteorder == "big":
            wave.byteswap()
        return wave.tobytes()


def to_mp3(sound: bytes, rate: int) -> bytes:
    command = [part.format(rate=int(rate)) if part == "{rate}" else part for part in FFMPEG]
    return subprocess.run(command, input=sound, capture_output=True, check=True, timeout=120).stdout


def read_key(path: Path) -> str:
    info = path.stat()
    if stat.S_IMODE(info.st_mode) & 0o077:
        raise SystemExit(f"Other people on this computer can read {path}. Run: chmod 600 {path}")
    key = path.read_text().strip()
    if not KEY.fullmatch(key):
        raise SystemExit(f"{path} doesn't hold a machine key. Copy it again from Settings on the website.")
    return key


def one_turn(website: Website, engine) -> float:
    """Asks once and does what it gets. The seconds to wait before asking again."""
    status, work = website.ask(engine.voices)
    if status == 401:
        log("The website doesn't take this key. Is the machine switched off in Settings?")
        return 300
    if status == 204:
        return ASK_EVERY
    if not work:
        log(f"The website's answer made no sense ({status}).")
        return 60
    clip = None
    if DONATED.fullmatch(work["voice"]):
        clip = website.clip(work)
        if not clip:
            log("A donated voice was taken back before it was read.")
            return 5
    started = time.monotonic()
    sound = engine.read(work["voice"], work["text"], clip)
    took = time.monotonic() - started
    length = len(sound) / 4 / engine.rate
    status = website.give(work, to_mp3(sound, engine.rate))
    log(f"{length:.0f} seconds of {'a donated voice' if clip else work['voice']}, {length / max(took, 0.001):.1f}x faster than talking: {'handed in' if status == 204 else f'not taken ({status})'}")
    return 0 if status in (204, 409) else 30


def main() -> None:
    parser = argparse.ArgumentParser(description="Reads NEON's episodes aloud.")
    parser.add_argument("--website", required=True, help="https://needlesslyengineeredonlinenetwork.com, or a test copy's address")
    parser.add_argument("--key-file", type=Path, required=True)
    parser.add_argument("--voices", type=Path, default=Path("voices"), help="folder with the voice files")
    parser.add_argument("--temperature", type=float, default=0.7)
    parser.add_argument("--threads", type=int, default=min(4, os.cpu_count() or 2))
    parser.add_argument("--config", help=argparse.SUPPRESS)
    parser.add_argument("--test-tone", nargs="+", metavar="VOICE", help="hum instead of talking, to test the line")
    parser.add_argument("--test-speed", type=float, default=20, help=argparse.SUPPRESS)
    args = parser.parse_args()

    website = Website(args.website, read_key(args.key_file))
    engine = TestTone(args.test_tone, args.test_speed) if args.test_tone else PocketVoice(args.voices, args.temperature, args.threads, args.config)
    if not engine.voices:
        raise SystemExit(f"There are no voices in {args.voices}.")
    log(f"Ready with {len(engine.voices)} voice{'' if len(engine.voices) == 1 else 's'}.")
    while True:
        try:
            wait = one_turn(website, engine)
        except (OSError, subprocess.SubprocessError) as err:
            # Never the text: only what kind of trouble it was.
            log(f"Something went wrong: {type(err).__name__}. Trying again in a minute.")
            wait = 60
        except Exception as err:
            log(f"Couldn't read this piece: {type(err).__name__}. Another machine gets it, or Microsoft's voice.")
            wait = 60
        time.sleep(wait)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
