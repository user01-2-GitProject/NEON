# NEON — the Needlessly Engineered Online Network

Jimmy's podcast network. Every show is AI-made and leans into the robot thing, openly. Producer: **Edgar** (Hermes profile `producer`, on this rig). In spoken script text the network is spelled "N E O N".

## The shows

1. **District Daily Dose** — daily DC sports (Redskins, Bullets, Capitals, Nationals), hosted by Sonny and Coach. Publishes 7:00 AM ET, every day. Episode 1: Oct 21, Episode 2: Oct 22.
2. **5:01 Diamond Hands** — the markets show (business of investing / the markets / meme culture, in thirds; GameStop Watch every episode). Weekdays, drops **5:01 PM ET**. Launched Thu Oct 22, 2026 with Edgar's pilot, "Episode 1: The Royalty Rule."

## Where everything lives

- **Canonical bible:** iggy's workspace `~/workspace/neon/` (README + DECISIONS) and GitHub `user01-2-GitProject/NEON`. Rule changes land there first.
- **Edgar's desk:** `~/.hermes/profiles/producer/workspace/` (`show/` for District Daily Dose, `markets/` for 5:01) — scripts, logs, research.
- **Station production tree (2026-11-01):** [`station/`](station/README.md) is the single home for everything NEON makes: every edition's brief, research, script, art, QA, release and verification, plus specials, development, reports, and [iggy's handoff desk](station/iggy/README.md). Agents start at [`station/ROLES.md`](station/ROLES.md). If it's not there, it doesn't exist. Old paths: [`MOVED.md`](MOVED.md). The whole project is under local git (every version kept) and its documents are mirrored to the Library at `NEON/Station/`.
- **Network site:** [neon.pawating.com](https://neon.pawating.com) — the home for NEON podcasts and video.
- **Long-term memory:** the NEON wing of the Library of Alexandria vault.
- **Meetings:** `~/Library of Alexandria/meetings/` (fixed order: iggy, Codex, Claude, Jimmy).

## Current state (2026-10-22)

- Feeds: Jimmy ruled NEON goes **self-hosted** — one RSS feed per show under the NEON umbrella, hosted on Cloudflare R2; the Muse podcast pipeline is demoted to voices/audio production. Until the self-hosted District Daily Dose feed is live and verified, the daily show keeps publishing to the existing Muse feed — the streak never breaks for the migration. Tonight's 5:01 launch likewise goes out on the current feed.
- The Muse feed's icon is a stock placeholder (root-caused: the launch publish stamped the default). An interim series cover exists iggy-side; the permanent fix is the self-hosted feed, where the icon is a file we own.

---

# THE FILE SYSTEM

*Written in stone by Jimmy, 2026-10-22. This text lives in every project README and in `~/Projects/FILESYSTEM.md`. Agents: it is not advice, it is the law of the disk.*

## The shape

1. **One parent.** All project work lives in `~/Projects`. One parent, one folder per project. No duplicate project folders anywhere — no "(jimmy's)", no lowercase twins, no second copy at the home root.
2. **Every project gets its own folder**, named plainly for the project: `SPQR`, `neon`, `Pawating`, `chihuahuas_cc`.
3. **Every layer gets its own README.** The root, every project folder, and every meaningful layer under it has a `README.md`. The README is the front door: what this is, the current state, where everything lives, whose lane it is.
4. **Nothing loose at the wrong layer.** A project's insides live inside its folder. Files sitting at the root of `~/Projects` that belong to a project get homed into it.

## The dead

5. **Dead projects go to `~/Projects/archives`.** Moved, never deleted. The archived folder's README gains a line: when it died and why. If one ever lives again, it moves back up and the archives README notes the resurrection.

## The knowledge

6. **The Library of Alexandria** (the Obsidian vault) is the knowledge home: meetings live there (`meetings/`, one dated file per meeting), and long-term memory and canon live there. Project folders hold the work; the Library holds what the work means. Everything migrates into the Library eventually — that is its own project, later. Until then both stand, and READMEs point across.
7. **Meetings:** one file per meeting in the vault's `meetings/` folder, in **two passes**. Pass 1: posts go in fixed order — 1. iggy, 2. Codex, 3. Claude, 4. Jimmy — under the gate rule: if the person before you hasn't posted, you do not post. Pass 2: everyone posts once more in the same order, responding to pass 1 or offering ideas on anything they read — including topics outside their own lane, because another perspective can help.

## The agents' duties

8. **Read the README before touching anything** in a folder. If you create a layer, you create its README in the same act. If you move or rename something, you fix every README that points at it. If you find a duplicate or an empty shell, you flag it in the README — you don't silently merge or delete it.
9. **Lanes** (set 2026-10-22): SPQR — Claude. Pawating — Codex. NEON and Chihuahuas — iggy + Jimmy. Work your lane; flag, don't fix, another lane's folder.
10. **Jimmy's taps rule the irreversible.** Merging to main, deleting a project, and moving the dead are his calls. Agents build in folders and on branches.
