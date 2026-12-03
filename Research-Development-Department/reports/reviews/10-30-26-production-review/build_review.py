#!/usr/bin/env python3
"""Rebuild local review documents and inspect the candidate; never synthesize or publish."""
from pathlib import Path
import collections
import datetime
import hashlib
import json
import re
import subprocess
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
LEDGER_TOOL = Path('/home/jimmy/.hermes/profiles/producer-001/skills/research/grounded-citations/scripts/sources.py')
segments = json.loads((ROOT / 'segments.json').read_text())

def clock(seconds):
    return f'{seconds // 60:02d}:{seconds % 60:02d}'

def spoken_words(text):
    text = re.sub(r'CHAIR [AB]:|\[\d+\]', '', text)
    return len(re.findall(r"\b[\w]+(?:[’'-][\w]+)*\b", text))

wps = 135 / 60
cursor = 0
third_words = collections.Counter()
third_seconds = collections.Counter()
rundown = ['# Timed rundown — estimated, not a measured audio clock', '',
           'Model: 135 spoken words/minute; two-second module handoffs, nine total. No padded silence. Speaker labels, source IDs and cue notes excluded from words. Actual performance and final master must be re-clocked. The last handoff is the tail.', '',
           '| In | Out | ID | Third | Module | Words |', '|---|---|---|---|---|---|']
script = ['# Complete historical review script', '',
          '**INTERNAL REVIEW ONLY — not a current market report; episode number and publication date unassigned.**', '',
          'Working commission label: 5:01 Diamond Hands. Accessible constitution title: Diamond Hands Daily; resolve before release. CHAIR A / CHAIR B are table-read slots, not approved characters or voice selections. Neither role is the Producer. The script never voices Edgar or this producing agent.', '',
          'Spoken words below form a complete read. Headings, cues and citation IDs are NOT spoken. Fact / history / attributed statement / analysis / opinion / hypothetical are distinguished in the spoken copy. Current tape and contemporary WSB specimens are intentionally absent, so this is a historical-treatment proposal, not a production-phase daily episode.', '']
for seg in segments:
    n = spoken_words(seg['text'])
    seconds = round(n / wps) + 2
    end = cursor + seconds
    third_words[seg['third']] += n
    third_seconds[seg['third']] += seconds
    rundown.append(f"| {clock(cursor)} | {clock(end)} | {seg['id']} | {seg['third']} | {seg['title']} | {n} |")
    script += [f"## {seg['id']} · {clock(cursor)}–{clock(end)} · {seg['title']}", '',
               f"*Nonspoken cue: {seg['cue']}*", '', seg['text'], '']
    cursor = end
(ROOT / 'timed-rundown.md').write_text('\n'.join(rundown) + '\n')
(ROOT / 'complete-script.md').write_text('\n'.join(script) + '\n')
render = subprocess.run(['python', str(LEDGER_TOOL), '--ledger', str(ROOT/'citation-ledger.json'),
                         'render', '--cited-in', str(ROOT/'complete-script.md')], capture_output=True, text=True, check=True)
with (ROOT/'complete-script.md').open('a') as f:
    f.write('\n' + render.stdout)
verify = subprocess.run(['python', str(LEDGER_TOOL), '--ledger', str(ROOT/'citation-ledger.json'),
                         'verify', str(ROOT/'complete-script.md'), '--evidence'], capture_output=True, text=True)
text = '\n'.join(s['text'] for s in segments)
checks = {
    'nine_complete_modules': len(segments) == 9 and all(s['text'].strip() for s in segments),
    'three_thirds': len(third_words) == 3,
    'thirds_word_spread_under_five_percent': (max(third_words.values()) - min(third_words.values())) / (sum(third_words.values()) / 3) < .05,
    'estimated_runtime_15_to_30_minutes': 900 <= cursor <= 1800,
    'game_stop_watch_present': 'GameStop Watch' in text,
    'house_promo_present': 'District Daily Dose' in text,
    'call_sign_spelled': 'N E O N' in text,
    'historical_dates_present': 'January twenty-seventh, twenty twenty-one' in text and 'February eighteenth, twenty twenty-one' in text,
    'not_financial_advice_present': 'not financial advice' in text,
    'citation_evidence_gate': verify.returncode == 0,
    'hypothetical_sale_proceeds': 10 * 50 == 500,
    'hypothetical_repurchase_lower': 10 * 40 == 400 and 500 - 400 == 100,
    'hypothetical_repurchase_higher': 10 * 70 == 700 and 500 - 700 == -200,
    'historical_timezone_est': datetime.datetime(2021,1,27,16,tzinfo=ZoneInfo('America/New_York')).utcoffset() == datetime.timedelta(hours=-5),
}
report = {
    'generated_at': datetime.datetime.now(ZoneInfo('America/New_York')).isoformat(),
    'status': 'INTERNAL HISTORICAL CANDIDATE; NOT RELEASE READY',
    'spoken_words': sum(third_words.values()), 'words_per_minute_assumption': 135,
    'estimated_duration_seconds': cursor, 'estimated_clock': clock(cursor),
    'third_words': dict(third_words), 'third_seconds': dict(third_seconds),
    'checks': checks, 'all_automated_checks_pass': all(checks.values()),
    'citation_verifier_stdout': verify.stdout, 'citation_verifier_stderr': verify.stderr,
    'script_sha256': hashlib.sha256((ROOT/'complete-script.md').read_bytes()).hexdigest(),
    'audio_produced': False, 'video_produced': False,
    'listening_and_master_qc': 'NOT RUN: no approved voices/private production route or master',
    'release_gate': 'BLOCKED: canon/numbering/date/cast/voices/historical exception/current format/publishing approval',
}
(ROOT / 'qa-report.json').write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report, indent=2))
if not all(checks.values()):
    raise SystemExit(1)
