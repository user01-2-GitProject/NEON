#!/usr/bin/env python3
"""Build the Halloween Special script package — data/evidence/ledger registry. Run standalone."""
import subprocess, json, datetime, re
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path('/home/jimmy/Projects/neon/halloween-special-2026-10-31')
ROOT.mkdir(exist_ok=True)
SOURCE_TOOL = '/home/jimmy/.hermes/profiles/producer-001/skills/research/grounded-citations/scripts/sources.py'
LEDGER = str(ROOT / 'citation-ledger.json')

def ledger(*args):
    r = subprocess.run(['python', SOURCE_TOOL, '--ledger', LEDGER, *args], capture_output=True, text=True)
    out = r.stdout.strip()
    if out: print(out)
    if r.stderr.strip(): print('STDERR:', r.stderr.strip())
    return out

ledger('reset')

SOURCES = [
    # EP9 verified close data — machine transcript (our own production-review work)
    ('https://neon.pawating.com/501-diamond-hands/feed.xml', 'EP9 verified RSS metadata — Oct30 close data source record'),
    # GameStop warrant mechanics — SEC EDGAR 8-K
    ('https://www.sec.gov/Archives/edgar/data/1326380/000132638026000064/gme-20261019.htm', 'GameStop 8-K Oct19 2026 — warrant expiry $32 strike terms'),
    # GameStop IR press release
    ('https://investor.gamestop.com/news-releases/news-details/2026/GameStop-Reminds-Holders-of-October-30-2026-Warrant-Expiration-Date/default.aspx', 'GameStop IR Oct19 2026 — warrant expiration reminder'),
    # Warrant mechanics education
    ('https://optionspilot.app/blog/gamestop-gme-warrants-expire-october-30-2026-warrants-vs-options', 'OptionsPilot Oct26 2026 — warrant vs options educational explainer'),
    # Original warrant FAQ (SEC exhibit)
    ('https://www.sec.gov/Archives/edgar/data/1326380/000132638025000073/a993-warrantdistributionfa.htm', 'GameStop warrant FAQ 2025 — Oct30 2026 expiry, worthless if unexercised'),
    # ExxonMobil IR Q3
    ('https://investor.exxonmobil.com/company-information/press-releases/detail/1213/exxonmobil-announces-third-quarter-2026-results', 'ExxonMobil Q3 2026 earnings Oct30 2026 — $15.4B GAAP, $4.23 adj EPS'),
    # Starbucks IR Q4 FY2026
    ('https://investor.starbucks.com/news/financial-releases/news-details/2026/Starbucks-Reports-Q4-and-Full-Fiscal-Year-2026-Results/default.aspx', 'Starbucks Q4 FY2026 Oct29 2026 — turnaround results'),
    # CNBC reporting — Intel day
    ('https://www.cnbc.com/2026/10/30/amazon-intel-earnings-big-tech-ai-spending-concerns.html', 'CNBC Oct30 2026 — Intel/Amazon earnings AI spending report'),
    # Yahoo Finance Intel worst-day history
    ('https://finance.yahoo.com/markets/article/intel-stock-plunges-nearly-29-its-worst-day-since-1974-205955309.html', 'Yahoo Finance Oct30 2026 — Intel worst day since 1974 historical context'),
    # AltIndex WSB tracker — dated Oct 31 2026
    ('https://altindex.com/wallstreetbets', 'AltIndex WSB tracker Oct31 2026 — last 24h mention rankings with sentiment'),
]

for url, title in SOURCES:
    ledger('add', url, '--title', title)

ledger('list')
print('\nLedger built. Source count:', len(SOURCES))
