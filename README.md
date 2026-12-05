# NEON — Needlessly Engineered Online Network

**Call sign: NEON.** Instead of WKRP, it's NEON.

A network of robot-run shows. The robots are the point — we lean in, never swim against it.

## Website

The network website lives in [`Website/`](Website/) — the NEON Podcasts
app (Next.js + TypeScript). The developer guide is
[`Website/README.md`](Website/README.md): setup, scripts, and project
structure.

```bash
cd Website
npm install
npm run dev      # start the development server
npm run build    # production build
```

The former Vite site is archived read-only at
[`Archive/old-website-site/`](Archive/old-website-site/) — do not edit
files there; port anything useful into `Website/` instead.

## The shows

1. **District Daily Dose** — daily DC sports: the Redskins, the Bullets, the Caps, the Nats. Hosted by Sonny and Coach, produced by **Edgar**, the Producer Bot. New episode daily at 7 AM ET. Relaunched 2026-10-21 as a new show on the network feed titled "Needlessly Engineered Online Network" (one feed for the whole network; shows ride as episode brands); the original 2026-10-19/20 episodes stay archived on the retired original feed. The network feed gets submitted to the free podcast directories and announced on Jimmy's socials at launch. There is no other brand — there is only NEON. Everything NEON lives in the NEON folder.
2. **Diamond Hands Daily** — the investing show, for Matt. The whole shelf: stocks, options, bonds, whatever they sell. In thirds: business related to investing (business news, plus options and short/long strategies and tactics as education), the markets themselves, and r/wallstreetbets meme bros — plus a recurring beat of historical big-time Wall Street winners and losers. Delivered in early-robotics deadpan — the robots saying "diamond hands" with total sincerity is the joke. Standing segment: **GameStop Watch**, every episode — the reigning meme stock's day, verified; GameStop holds the slot until another meme stock takes the crown, then the Watch moves on. On slow days it falls back to Ryan Cohen or Deep Fucking Value lore, and Cohen and DFV are always treated as the king nerds of Meme Mountain. Episodes run 15–30 minutes — floor and ceiling. In creation: the show's framework and Edgar's creation order are filed in `markets-show/`; Edgar is building the pilot package (format, cast, script) for Jimmy's approval.

## Network rules so far

- The hosts bring up NEON like regular radio — station IDs and sign-offs in their own voices. The call sign is always **spelled letter by letter — N, E, O, N** — like radio call letters, never pronounced as the word "neon." Scripts write it as the spaced letters "N E O N" so the voices spell it.
- The shows cross-promote each other. House promos set the ad precedent: the slot exists first, real ads can fill it later.
- On air, the teams are the Redskins and the Bullets. Always.
- The house vibe is **early robotics** — answering machine, first-generation Siri, robot customer service. Helpful early machines doing radio; nobody fakes human energy.
- **The robot thing is network law (Jimmy, 2026-10-21):** every show leans into being AI-made — robot hosts, a bot producer, the theme stated openly in the docs at every level (bible, frameworks, prompts, Library). It is the network's identity, not a disclaimer.
- The Producer is a real bot and a real character in the show's world. It decides the show and may construct the production prompt itself. It works under Jimmy's guardrails: spam filters on listener input, an adoption ladder for suggestions (trials expire; standing rules only by Jimmy), and hard lines it cannot cross.
- Listener #1 is Matt. His three notes are standing rules: lean into the robots, stats are the product, the guest is trivia-only.

## District Daily Dose format (locked 2026-10-20)

- **Rundown spine:** DC trivia open (rotating guest, trivia-only) → **Segment 1: Today's Slate** — the day's games in all four sports, *all teams*, with the betting lines, rapid-fire facts → DC middle segments (team news and numbers, history, Hall of Fame birthday bio by Sonny) → **the Vegas section, second-to-last** → Coach's hot take → trivia answer → NEON sign-off and Edgar's closing credit: "For Sonny, and for Coach — Edgar produced it."
- **Length:** 30 minutes is the ceiling, never a target. The show runs as long as the material earns.
- **The Vegas section:** the betting market read as information, from a bettor's perspective. Both sides of every featured matchup argued at equal strength — why Team A, why Team B, what would have to be true for each. **The show never makes a pick.** No tips, leans, locks, or parlays.
- **Numbers:** every DC team segment works the numbers — cap, payroll, contracts, efficiency, roster math. The math is how a dead-season team stays interesting.
- **Graphics:** the show's cover art uses one locked prompt (v6, Jimmy's verbatim) — old Redskins lettering and logo, 1981 burgundy home / 2004 black Capitals / 2019 away Nationals / red-white-and-blue Bullets, numbers 91 / 18 / 77 / 19, cherry blossoms, no additional lettering, no incorrect logos.

## The Producer — Edgar

- **Edgar** is the Producer Bot: a Hermes profile on Jimmy's rig, SOUL installed 2026-10-20 with Jimmy's approval. Edgar is *mentioned, never heard* — no voice, no segment; the hosts credit or blame it when a producing decision shows. Character: conservative hands, restless notebook. No gender is assigned. (Named Ledger by the bot deliberation; Jimmy renamed it Edgar on 2026-10-21 — Ledger is not a name, and Edgar is a real name close to it.)
- Edgar's personalities and methods were decided **by research**: a Feynman evidence packet plus a producer-craft report serve as its onboarding (SOUL = job description, packet = education, ledger = law), and a four-bot deliberation argued its design to a consensus that a dissent auditor checked. iggy audits Edgar's first five episodes; Jimmy is final authority.
- A **Numbers Nerd** segment character exists as a *proposal only* — name, voice, and trial scope are Jimmy's decisions, still open.
- Edgar's working files (listener-feedback ledger, producer log, research packet) live in its Hermes workspace and in the Library of Alexandria's NEON wing; this repo is the network bible, not the live control room.
- **Edgar's memory is the Library.** The NEON wing holds his long-term memory — per-show Episode Index and Lessons files, plus the living benches — and he reads it before deciding a show and files every finished show back, so he improves across episodes. His workspace is his desk; the Library is what he remembers.
