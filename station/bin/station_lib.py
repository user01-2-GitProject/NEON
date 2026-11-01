"""Shared constants for the NEON station tools. One place to change the schedule."""
import json, datetime as dt
from pathlib import Path
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
ROOT = Path(__file__).resolve().parent.parent          # .../neon/station
PROJECT = ROOT.parent                                  # .../neon
VAULT_MIRROR = Path("/home/jimmy/Library of Alexandria/NEON/Station")

SHOWS = {  # slug: producer
    "ddd": "producer-002", "diamond-hands": "producer-001",
    "mint-condition": "producer-001", "pull-rates": "producer-002",
}
STAGES = [  # (folder, owner or None = show producer)
    ("00-brief", None), ("10-research", "specialist-001"), ("20-script", "writer-001"),
    ("30-art", "images-001"), ("40-qa", "specialist-002"), ("50-release", "specialist-002"),
    ("60-verify", "specialist-002"),
]
# Daily editions that must exist. weekday(): Mon=0 .. Sun=6. Time = drop, 24h for code.
EDITIONS = [
    # show, edition, days, drop (h, m), audio_by
    ("ddd", "daily", range(7), (7, 0), "iggy (Muse, interim)"),
    ("diamond-hands", "am", range(5), (5, 1), "iggy (Muse Sterling voice)"),
    ("diamond-hands", "pm", range(5), (17, 1), "iggy (Muse Sterling voice)"),
]

def now_et():
    return dt.datetime.now(ET)

def resolve_date(s):
    t = now_et().date()
    if s in (None, "today"): return t
    if s == "tomorrow": return t + dt.timedelta(days=1)
    if s == "yesterday": return t - dt.timedelta(days=1)
    return dt.date.fromisoformat(s)

def edition_dir(show, date, ed):
    return ROOT / "shows" / show / f"{date.isoformat()}-{ed}"

def expected(date):
    return [(s, e, dt.datetime(date.year, date.month, date.day, *drop, tzinfo=ET), audio)
            for s, e, days, drop, audio in EDITIONS if date.weekday() in days]

def scaffold(d, producer, extra=None):
    for s, _ in STAGES:
        (d / s).mkdir(parents=True, exist_ok=True)
    st = d / "STATUS.json"
    if not st.exists():
        data = {"edition": d.name, "created": now_et().isoformat(timespec="seconds"),
                "stages": {s: {"owner": o or producer, "state": "pending", "updated": None, "blocker": None}
                           for s, o in STAGES}}
        data.update(extra or {})
        st.write_text(json.dumps(data, indent=2) + "\n")
    return d

def h12(t):
    return t.strftime("%-I:%M %p").replace(":00 ", " ")
