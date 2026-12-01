---
title: NEON Station — the one production tree
date: 2026-11-23
type: sop
category: Network-SOP
tags: neon, sop
---
# NEON Station — the one production tree

_Seat note (2026-11-23): the specialist/producer seats named in this tree were stripped with the Hermes crew on 2026-11-20. Folder ownership now runs under the current model — Rockefeller (research, brief, script), iggy (QA, release, verify, publish). The tree below is the record of the seat layout._

_Created Nov 1, 2026 by the N.E.O.N. President on Jimmy's order. Owner of the structure: President. Owner of each stage folder: the role named in it._

**The law: if it is not in this tree, it does not exist.** Chat replies, cron logs (`~/.hermes/profiles/*/cron/output/`) and private profile workspaces are scratch, not deliverables. All times are Eastern, 12-hour clock.

## Layout

```
~/Projects/neon/
  README.md                 project front door
  MOVED.md                  old path -> new path map (Nov 1 reorganization)
  station/
    README.md               this file — the system
    ROLES.md                what each agent reads, writes, and when   <- every agent reads this
    bin/                    tools (see below)
    shows/<show>/<YYYY-MM-DD>-<edition>/
        STATUS.json         stage states (only edit with bin/stage)
        00-brief/           producer       brief.md
        10-research/        specialist-001 sources.json, claims.json, notes.md
        20-script/          writer-001     script.md, rundown.md, title.txt, description.txt
        30-art/             images-001     cover.png, prompt.txt
        40-qa/              specialist-002 qa-report.md  (PASS / BOUNCE)
        50-release/         specialist-002 metadata.json + copy of the iggy ticket + iggy's receipt
        60-verify/          specialist-002 verify.json   (VERIFIED / FAILED)
    specials/<YYYY-MM-DD>-<slug>/           same stage shape
    iggy/                   the ONLY handoff point to iggy (see iggy/README.md)
        inbox/  outbox/  done/
    development/            pilots, concepts, brand, ideas (IDEAS.md)
    reports/analytics/<date>/   reports/reviews/<date>-<name>/   reports/meetings/<date>.md
    roles/                  preserved show method and format law, referenced by ROLES.md
    archive/                backups and retired material — read-only
    _unsorted/<date>/       where the keeper puts anything dropped loose at the project root
```

Show slugs: `ddd` (District Daily Dose), `diamond-hands` (5:01 Diamond Hands), `mint-condition`, `pull-rates`.
Editions: `daily` for DDD and weeklies, `am` / `pm` for Diamond Hands.

## Tools (`station/bin/`)

| Command | What it does |
|---|---|
| `new-edition ddd tomorrow daily` | Make an edition folder (never overwrites). The keeper also does this automatically for today and tomorrow. |
| `stage <edition-folder> 20-script done` | Record your stage: `working`, `done`, `blocked "reason"`, `cut "reason"`. Refuses `done` on an empty folder. |
| `sweep [today\|tomorrow\|date] [--due 2]` | Show every edition's stages and what's missing. |
| `keeper` | Runs every 15 minutes: makes folders, moves strays, saves git history, copies documents to Obsidian. |

## Rules for every stage

1. **Read upstream from the folder; write only to your own stage folder.** No DMs as handoffs.
2. **Mark your stage** with `bin/stage` when you start, finish, or get stuck.
3. **Never overwrite a delivered file.** Revisions are `-v2`, `-v3`; the highest number is current.
4. **A missing input is a blocker, not permission to invent.** Mark `blocked` with the exact missing file or claim, then do what you can.
5. **The show must go on.** At the deadline, ship what passed QA; mark what was dropped as `cut`.
6. Data and evidence are JSON. Editorial thinking is Markdown.
7. Nothing is ever deleted. Git keeps every version and the keeper pushes it to the **private** GitHub repo `user01-2-GitProject/neon-station` every 15 minutes. The Obsidian copy only adds. The public `user01-2-GitProject/NEON` repo (the network bible: README, DECISIONS) is also ours to keep, but station material never goes there.

## The clock (Eastern, 12-hour)

| Step | Owner | DDD (drops 8:00 AM daily) | DH AM (drops 5:01 AM, weekdays) | DH PM (drops 5:01 PM, weekdays) |
|---|---|---|---|---|
| Research (overnight) | specialist-001 | 9:00 PM night before | 9:00 PM night before | — |
| Research (update) | specialist-001 | 2:00 AM | 2:00 AM | 1:30 PM |
| Brief | producer | 4:30 AM (producer-002) | 2:45 AM (producer-001) | 2:30 PM (producer-001) |
| Script | writer-001 | 5:00 AM | 3:00 AM | 3:00 PM |
| Cover art (works from the brief) | images-001 | 5:15 AM | 3:15 AM | 3:15 PM |
| QA + release ticket to iggy | specialist-002 | 6:30 AM | 4:00 AM | 4:00 PM |
| Sweep alerts (silent when clear) | President (automatic) | 6:30, 7:30 and 9:00 AM | 3:30, 4:30 and 6:30 AM | 3:30, 4:30 and 6:00 PM |
| **iggy picks up, renders, publishes** | iggy | **7:00 AM** | **4:15 AM** | **4:15 PM** |
| Live verification | specialist-002 | 8:20 AM | 5:20 AM | 5:20 PM |

DDD moved to an 8:00 AM drop on Nov 1, 2026 (iggy reported Jimmy's Oct 31 ruling; confirmed in the Nov 1 meeting). Expected editions, drop times and deadlines live in `bin/station_lib.py`.

## Audio and publishing (as of Nov 1, 2026)

The Muse voice pack belongs to iggy alone. **Diamond Hands audio (Sterling, Dee) is rendered and published by iggy** unless we find an equivalent Sterling voice. DDD also runs on iggy's Muse voices (Sonny, Coach), so it goes through iggy too. Jimmy's Nov 1 direction: iggy is not cut out. She keeps publishing to the Muse feed and the self-hosted feeds in whatever capacity we settle on. New shows (Mint Condition, Pull Rates) were planned on Kokoro under that Nov 1 direction; voice production now runs on Muse TTS, with casts set at launch (2026-11-23).

## Related

- [[POINTERS]] — where everything lives
- [[ROLES]] — network roles
- [[Decisions]] — decision log
- [[Programming Grid]] — the show grid
- [[ddd-producer-method]] — DDD producer method
- [[diamond-hands-format-law]] — Diamond Hands format law
