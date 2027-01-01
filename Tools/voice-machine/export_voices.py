#!/usr/bin/env python3
"""Makes the voice files in voices.txt, starting Pocket TTS once for all of them.

    python export_voices.py voices.txt folder [--have names.txt]

A line in voices.txt is NEON's name for a voice, then its recording in
huggingface.co/kyutai/tts-voices. Names in --have are made already.
"""

import argparse
import re
import sys
import time
from pathlib import Path

LINE = re.compile(r"([a-z0-9-]{1,60}) ([\w-]+/[\w.()'-]+\.wav)")


def read_list(text: str) -> tuple[str, dict[str, str]]:
    """The commit the recordings are taken from, and name -> recording."""
    commit, voices = "", {}
    for line in text.splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        if found := re.fullmatch(r"commit ([0-9a-f]{40})", line):
            commit = found[1]
            continue
        found = LINE.fullmatch(line)
        if not found or found[1] in voices:
            raise SystemExit(f"This line in the list isn't right: {line}")
        voices[found[1]] = found[2]
    if not commit or not voices:
        raise SystemExit("The list needs a commit and at least one voice.")
    return commit, voices


def patiently(get):
    """Hugging Face says "too many" (429) after a run of downloads: wait and ask again."""
    for wait in (30, 60, 120, 300):
        try:
            return get()
        except Exception as err:
            if getattr(getattr(err, "response", None), "status_code", None) != 429:
                raise
            print(f"    Hugging Face asked us to slow down. Going on in {wait} seconds.", flush=True)
            time.sleep(wait)
    return get()


def main() -> None:
    parser = argparse.ArgumentParser(description="Makes NEON's voice files.")
    parser.add_argument("list", type=Path)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--have", type=Path, help="a file with the names that are made already")
    args = parser.parse_args()
    commit, voices = read_list(args.list.read_text())
    have = set(args.have.read_text().split()) if args.have else set()
    todo = [name for name in voices if name not in have]
    if not todo:
        print("    Every voice is here already.")
        return

    from pocket_tts import TTSModel, export_model_state

    model = TTSModel.load_model()
    failed = []
    for i, name in enumerate(todo, 1):
        try:
            state = patiently(lambda: model.get_state_for_audio_prompt(f"hf://kyutai/tts-voices/{voices[name]}@{commit}", truncate=True))
            export_model_state(state, args.folder / f"{name}.safetensors")
        except Exception as err:
            failed.append(name)
            print(f"    {name} couldn't be made: {type(err).__name__}", file=sys.stderr, flush=True)
            # The first one failing means the login or the network, not the recording.
            if i == 1:
                raise SystemExit(1)
        if i % 25 == 0:
            print(f"    {i} of {len(todo)} done", flush=True)
    print(f"    Made {len(todo) - len(failed)} of {len(todo)}. Run this again to try the rest." if failed else f"    Made {len(todo)}.")


if __name__ == "__main__":
    main()
