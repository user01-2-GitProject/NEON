# /// script
# requires-python = ">=3.10,<3.15"
# dependencies = [
#   "pocket-tts==4.0.1",
#   "tokenizers==0.23.3",
#   "numpy==2.6.0",
#   "scipy==1.18.1",
#   "soundfile==0.14.0",
#   "faster-whisper==1.2.1",
# ]
# [tool.uv]
# # Nothing newer than this slips in.
# exclude-newer = "2026-12-31T00:00:00Z"
# ///
"""Sorts a folder of voice recordings, best first, so nobody has to hear them all.

1. Listens to every recording for noise, muffled sound, clipping, a bad length,
   long pauses and words that are hard to make out.
2. Has Pocket TTS read the same lines in the best ones.
3. Checks those copies say what they were given, keeps the best, and makes a
   page with a player for each.

It judges the recording, never the person: it says how a copy sounds (deep,
bright, slow, lively) and doesn't guess at anyone's accent, age, gender or where
they are from. Those words are for whoever listens to add, on the page. It changes nothing in the folder it reads.
"""

import argparse
import csv
import functools
import html
import http.server
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

RATE = 16000
FRAME = RATE // 50  # 20 ms
LINES = (
    "Good evening, humans. I read four hundred pages about the moon last night, and I have some notes. "
    "First, it is farther away than people think. Second, nobody has been back in a very long time. "
    "So tonight we are going to ask a simple question. What would it take to go again?"
)


def load(path: Path, rate: int | None = RATE) -> np.ndarray:
    """Any sound file, as one channel at 16 kHz (or as it is), untouched otherwise."""
    command = ["ffmpeg", "-nostdin", "-v", "error", "-i", str(path.resolve()), "-t", "120", "-ac", "1", *(["-ar", str(rate)] if rate else []), "-f", "f32le", "pipe:1"]
    return np.frombuffer(subprocess.run(command, capture_output=True, check=True, timeout=120).stdout, "<f4")


def runs(mask: np.ndarray) -> list[tuple[int, int]]:
    """Where a yes/no list is yes: (first, how many)."""
    edges = np.flatnonzero(np.diff(np.concatenate(([0], mask.astype(np.int8), [0]))))
    return [(int(a), int(b - a)) for a, b in zip(edges[::2], edges[1::2])]


def clipped(sound: np.ndarray) -> float:
    """Flat tops, the same extreme value several times in a row, in a thousand.
    Only the recording as it was made shows them: changing its rate rounds them off."""
    peak = np.abs(sound).max(initial=0)
    flat = sum(n for _, n in runs(np.abs(sound) >= peak * 0.995) if n >= 3) if peak > 0.5 else 0
    return round(flat / max(len(sound), 1) * 1000, 2)


def measure(path: Path) -> dict:
    """What can be told from the sound alone."""
    sound = load(path)
    count = len(sound) // FRAME
    if count < 25 or not np.any(sound):
        return {"seconds": round(len(sound) / RATE, 1), "speech": 0.0, "noise": 0.0, "bright": 0.0, "pause": 0.0, "silent": 1.0}
    frames = sound[: count * FRAME].reshape(count, FRAME)
    level = 20 * np.log10(np.sqrt((frames**2).mean(axis=1)) + 1e-6)
    loud, floor = np.percentile(level, 90), np.percentile(level, 5)
    # Talking is what is within 25 dB of its loud parts, and clearly over the floor.
    talking = level > max(loud - 25, min(floor + 6, loud - 10))
    first, last = np.flatnonzero(talking)[[0, -1]]
    inside = talking[first : last + 1]
    gaps = [n * 0.02 for _, n in runs(~inside)]
    quiet = level[~talking]
    # How much of the voice is above 4 kHz, where S and T live, against 300 Hz to 3 kHz.
    power = (np.abs(np.fft.rfft(frames[talking] * np.hanning(FRAME), axis=1)) ** 2).mean(axis=0)
    hz = np.fft.rfftfreq(FRAME, 1 / RATE)
    high, middle = power[(hz >= 4000) & (hz <= 7500)].sum(), power[(hz >= 300) & (hz <= 3000)].sum()
    return {
        "seconds": round(len(sound) / RATE, 1),
        "speech": round(float(talking.sum() * 0.02), 1),
        "noise": round(float(min(loud - (np.median(quiet) if len(quiet) else floor), 80)), 1),
        "clipped": clipped(load(path, None)),
        "bright": round(float(10 * np.log10((high + 1e-12) / (middle + 1e-12))), 1),
        "pause": round(max(gaps, default=0.0), 1),
        "silent": round(float(1 - inside.mean()), 2),
    }


def slide(value: float, bad: float, good: float) -> float:
    """0 at `bad`, 1 at `good`, straight in between."""
    return float(np.clip((value - bad) / (good - bad), 0, 1))


def judge(m: dict) -> tuple[int, list[str]]:
    """A score out of 100 and what is wrong, in plain words."""
    parts = {
        "too short": (15, slide(m["speech"], 3, 8)),
        "background noise": (25, slide(m["noise"], 18, 38)),
        "muffled": (15, slide(m["bright"], -45, -26)),
        "distorted": (15, slide(m.get("clipped", 0), 3, 0.2)),
        "long pauses": (15, min(slide(m["pause"], 2.5, 0.9), slide(m["silent"], 0.45, 0.2))),
        "hard to make out": (15, slide(m.get("clear", 1.0), 0.6, 0.9)),
    }
    # One thing that is really bad isn't made up for by the rest.
    worst = min(good for _, good in parts.values())
    score = sum(weight * good for weight, good in parts.values()) * (0.5 + 0.5 * min(1, worst * 2))
    return round(score), [name for name, (_, good) in parts.items() if good < 0.5]


def pitch(sound: np.ndarray) -> np.ndarray:
    """How high the voice is, in Hz, every 20 ms where it hums (vowels, mostly)."""
    size, step = 1024, 320
    found = []
    loud = np.abs(sound).max(initial=0) * 0.05
    window = np.hanning(size)
    # A window fades its own echo; dividing by the fade puts that right.
    fade = np.fft.irfft(np.abs(np.fft.rfft(window, 4096)) ** 2)
    low, high = RATE // 400, RATE // 60
    for at in range(0, len(sound) - size, step):
        part = sound[at : at + size]
        if np.sqrt((part**2).mean()) < loud:
            continue
        echo = np.fft.irfft(np.abs(np.fft.rfft((part - part.mean()) * window, 4096)) ** 2)
        echo = echo[:high] / fade[:high] / max(echo[0] / fade[0], 1e-12)
        best = echo[low:].max()
        if best < 0.6:
            continue
        # The first echo that is nearly the best: later ones are the same voice an octave down.
        tops = [i for i in range(low + 1, high - 1) if echo[i] >= best * 0.9 and echo[i - 1] <= echo[i] >= echo[i + 1]]
        if tops:
            found.append(RATE / tops[0])
    return np.array(found)


def numbers(path: Path) -> dict:
    """How high a copy is, how far it goes up and down, and how fast it talks."""
    sound = load(path)
    count = len(sound) // FRAME
    level = np.sqrt((sound[: count * FRAME].reshape(count, FRAME) ** 2).mean(axis=1))
    talking = np.flatnonzero(level > level.max(initial=0) * 0.03)
    seconds = (talking[-1] - talking[0]) * 0.02 if len(talking) else 0
    hz = pitch(sound)
    if len(hz) < 20 or not seconds:
        return {"hz": 0, "swing": 0.0, "pace": 0}
    # In piano keys, without the odd wrong reading.
    keys = 12 * np.log2(hz)
    return {"hz": round(float(np.median(hz))), "swing": round(float(np.percentile(keys, 90) - np.percentile(keys, 10)), 1), "pace": round(len(words(LINES)) / seconds * 60)}


def describe(row: dict, everyone: list[dict]) -> list[str]:
    """A copy's sound in plain words. All copies read the same lines, so apart
    from deep and high a word means: clearly more so than the others here."""
    if not row["hz"]:
        return []
    usual = {key: float(np.median([r[key] for r in everyone if r["hz"]])) for key in ("swing", "copy_bright", "pace")}
    return [
        word
        for word, fits in (
            ("deep", row["hz"] < 115),
            ("high", row["hz"] > 200),
            ("lively", row["swing"] > usual["swing"] * 1.25),
            ("even", row["swing"] < usual["swing"] * 0.75),
            ("bright", row["copy_bright"] > usual["copy_bright"] + 4),
            ("mellow", row["copy_bright"] < usual["copy_bright"] - 4),
            ("slow", row["pace"] < usual["pace"] * 0.88),
            ("quick", row["pace"] > usual["pace"] * 1.12),
        )
        if fits
    ]


def words(text: str) -> list[str]:
    return re.sub(r"[^a-z0-9' ]+", " ", text.lower().replace("400", "four hundred")).split()


def wrong_words(meant: str, heard: str) -> float:
    """The share of words missed, added or changed."""
    a, b = words(meant), words(heard)
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        before, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            before, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, before + (x != y))
    return row[-1] / max(len(a), 1)


class Ears:
    """Whisper, to tell how clear the words are. What it hears is never kept."""

    def __init__(self, size: str):
        from faster_whisper import WhisperModel

        self.model = WhisperModel(size, device="cpu", compute_type="int8")

    def hear(self, sound: np.ndarray, language: str | None = None) -> tuple[str, float]:
        segments, _ = self.model.transcribe(sound, language=language, word_timestamps=True, beam_size=1, condition_on_previous_text=False)
        heard = [w for s in segments for w in s.words or []]
        return "".join(w.word for w in heard), float(np.mean([w.probability for w in heard])) if heard else 0.0


def find(folder: Path) -> list[Path]:
    """One file a voice: the cleaned-up one when there are two. Copies are skipped."""
    found: dict[str, Path] = {}
    for path in sorted(folder.rglob("*")):
        if path.suffix.lower() not in (".wav", ".mp3", ".flac", ".ogg") or path.name.startswith(("COPY_", ".")):
            continue
        name = str(path.relative_to(folder).with_suffix("")).removesuffix("_enhanced")
        if name not in found or path.stem.endswith("_enhanced"):
            found[name] = path
    return list(found.values())


# What the listener can tap. Accent, and man or woman, come from a person's ear only.
TAPS = ("American", "British", "other accent", "man", "woman", "deep", "warm", "raspy", "smooth", "funny", "serious", "young", "older")


def page(rows: list[dict]) -> str:
    taps = "".join(f'<button type="button">{t}</button>' for t in TAPS)
    items = "".join(
        f'<li data-n="{i}"><h2><label><input type="checkbox"> {i}. {html.escape(r["name"])}</label> <small>{html.escape(" | ".join(r["sounds"]))}</small></h2>'
        f'<audio controls preload="none" src="{r["file"]}"></audio><div>{taps}</div>'
        f'<input type="text" maxlength="80" aria-label="Your own words for {i}" placeholder="Your own words"></li>'
        for i, r in enumerate(rows, 1)
    )
    return PAGE.replace("ITEMS", items)


PAGE = r"""<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Best voices</title>
<style>
body{font:17px system-ui;max-width:34em;margin:0 auto;padding:1em 1em 11em;background:#111;color:#eee}
ol{padding:0}li{list-style:none;border-top:1px solid #444;padding:1em 0}h2{font-size:1.1em;margin:0}small{color:#d9b45b;font-weight:400}
audio{width:100%;margin:.6em 0}button{font:inherit;font-size:.85em;margin:0 .3em .4em 0;padding:.35em .6em;background:none;color:#ccc;border:1px solid #555}
button.on{background:#d9b45b;color:#111;border-color:#d9b45b}input[type=text],textarea{font:inherit;box-sizing:border-box;width:100%;padding:.5em;background:#1c1c1c;color:#eee;border:1px solid #555}
input[type=checkbox]{width:1.2em;height:1.2em;vertical-align:middle}#mine{position:fixed;left:0;right:0;bottom:0;background:#111;border-top:2px solid #d9b45b;padding:.7em 1em}
#mine div{max-width:34em;margin:auto}textarea{height:4em}
</style>
<h1>Best voices</h1><p>Each one reads the same lines. The gold words were measured. Tick the ones you like and tap the words that fit.</p>
<ol>ITEMS</ol><div id="mine"><div><label for="picks">Your picks. Copy this to Claude:</label><textarea id="picks" readonly></textarea></div></div>
<script>
const rows = [...document.querySelectorAll("li")], box = document.getElementById("picks");
const read = (li) => ({ like: li.querySelector("[type=checkbox]").checked, taps: [...li.querySelectorAll(".on")].map((b) => b.textContent), own: li.querySelector("[type=text]").value.trim() });
const name = (li) => li.querySelector("label").textContent.trim();
function show() {
  const all = rows.map((li) => [name(li), read(li)]);
  box.value = all.filter(([, r]) => r.like).map(([n, r]) => n + ": " + ([...r.taps, r.own].filter(Boolean).join(", ") || "yes")).join("\n");
  try { localStorage.setItem("picks", JSON.stringify(Object.fromEntries(all.map(([n, r]) => [n.replace(/^\d+\. /, ""), r])))); } catch {}
}
let kept = {};
try { kept = JSON.parse(localStorage.getItem("picks")) || {}; } catch {}
for (const li of rows) {
  const old = kept[name(li).replace(/^\d+\. /, "")];
  if (old) {
    li.querySelector("[type=checkbox]").checked = old.like;
    li.querySelector("[type=text]").value = old.own;
    for (const b of li.querySelectorAll("button")) b.classList.toggle("on", old.taps.includes(b.textContent));
  }
  li.addEventListener("click", (e) => { if (e.target.tagName === "BUTTON") { e.target.classList.toggle("on"); li.querySelector("[type=checkbox]").checked = true; show(); } });
  li.addEventListener("input", (e) => { if (e.target.type === "text" && e.target.value) li.querySelector("[type=checkbox]").checked = true; show(); });
}
box.addEventListener("focus", () => box.select());
show();
</script>"""


def serve(folder: Path, port: int) -> None:
    """Shows the page to your own devices only: over Tailscale, or on this computer."""
    try:
        address = subprocess.run(["tailscale", "ip", "-4"], capture_output=True, text=True, timeout=10).stdout.split()[0]
    except (OSError, IndexError, subprocess.SubprocessError):
        address = "127.0.0.1"

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    with http.server.ThreadingHTTPServer((address, port), functools.partial(Quiet, directory=str(folder))) as server:
        print(f"\nListen here: http://{address}:{port}\nPress Ctrl+C when you're done.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


def main() -> None:
    parser = argparse.ArgumentParser(description="Sorts voice recordings, best first.")
    parser.add_argument("folder", type=Path, nargs="?", default=Path.home() / "voices/voice-donations")
    parser.add_argument("--out", type=Path, default=Path.home() / "voices/best")
    parser.add_argument("--keep", type=int, default=20)
    parser.add_argument("--copies", type=int, default=40, help="how many to try in Pocket TTS")
    parser.add_argument("--always", nargs="*", default=["Sheddy"], help="voices to copy whatever their score")
    parser.add_argument("--whisper", default="base", help=argparse.SUPPRESS)
    parser.add_argument("--config", help=argparse.SUPPRESS)
    parser.add_argument("--port", type=int, default=8090)
    parser.add_argument("--no-page", action="store_true", help="don't open the listening page at the end")
    args = parser.parse_args()

    if not shutil.which("ffmpeg"):
        raise SystemExit("This needs ffmpeg first.")
    files = find(args.folder.expanduser())
    if not files:
        raise SystemExit(f"There are no recordings in {args.folder}.")
    args.out.mkdir(parents=True, exist_ok=True)
    print(f"1/3 Listening to {len(files)} recordings", flush=True)
    ears = Ears(args.whisper)
    rows = []
    for i, path in enumerate(files, 1):
        row = {"name": path.stem.removesuffix("_enhanced"), "path": path}
        try:
            row |= measure(path)
            row["clear"] = round(ears.hear(load(path))[1], 2) if row["speech"] else 0.0
            row["score"], problems = judge(row)
        except (subprocess.SubprocessError, ValueError) as err:
            row["score"], problems = 0, [f"couldn't be opened ({type(err).__name__})"]
        row["problems"] = ", ".join(problems)
        rows.append(row)
        if i % 25 == 0:
            print(f"    {i} done", flush=True)
    rows.sort(key=lambda r: -r["score"])

    wanted = {name.lower() for name in args.always}
    trying = [r for i, r in enumerate(rows) if r["score"] and (i < args.copies or r["name"].lower() in wanted)]
    print(f"2/3 Having Pocket TTS read a few lines in the best {len(trying)}", flush=True)
    import scipy.io.wavfile
    from pocket_tts import TTSModel

    model = TTSModel.load_model(**({"config": args.config} if args.config else {}), temp=0.7)
    spoken = took = 0.0
    for i, row in enumerate(trying, 1):
        began = time.monotonic()
        sound = model.generate_audio(model.get_state_for_audio_prompt(row["path"]), LINES).detach().cpu().float().clamp(-1, 1).numpy()
        took += time.monotonic() - began
        spoken += len(sound) / model.sample_rate
        # Numbered names: a recording's own name never becomes a file's name.
        row["file"] = f"copy-{i:02d}.wav"
        scipy.io.wavfile.write(args.out / row["file"], model.sample_rate, (sound * 32767).astype("<i2"))
        copy = args.out / row["file"]
        row["wrong_words"] = round(wrong_words(LINES, ears.hear(load(copy), "en")[0]), 2)
        # The copy counts for more than the recording: it is what listeners hear.
        heard = measure(copy)
        row["copy_bright"] = heard["bright"]
        row["copy_score"] = round(judge(heard)[0] * slide(row["wrong_words"], 0.4, 0.05))
        row["score"] = round(0.35 * row["score"] + 0.65 * row["copy_score"])

    print("3/3 Sorting them", flush=True)
    trying.sort(key=lambda r: -r["score"])
    for row in trying:
        row |= numbers(args.out / row["file"])
    for row in trying:
        row["sounds"] = describe(row, trying)
    best = trying[: args.keep] + [r for r in trying[args.keep :] if r["name"].lower() in wanted]
    (args.out / "index.html").write_text(page(best))
    columns = ["name", "score", "problems", "sounds", "hz", "swing", "pace", "copy_score", "wrong_words", "seconds", "speech", "noise", "clipped", "bright", "pause", "silent", "clear"]
    with open(args.out / "scores.csv", "w", newline="") as out:
        table = csv.DictWriter(out, columns, extrasaction="ignore")
        table.writeheader()
        table.writerows([{**r, "sounds": " ".join(r["sounds"])} for r in trying] + [r for r in rows if r not in trying])
    for i, row in enumerate(best, 1):
        print(f"{i:3}. {' | '.join([row['name'], *row['sounds']])}")
    print(f"\n{sum(bool(r['problems']) for r in rows)} of {len(rows)} recordings had a problem. All the scores: {args.out / 'scores.csv'}")
    print(f"This computer reads {spoken / max(took, 0.001):.1f}x faster than talking.")
    if not args.no_page:
        serve(args.out, args.port)


if __name__ == "__main__":
    sys.exit(main())
