---
title: 5:01 Diamond Hands — format law and production method
date: 2026-11-23
type: sop
category: Network-SOP/roles
tags: neon, sop
---
# 5:01 Diamond Hands — format law and production method

#diamond-hands #Producer #archive 

_Preserved from `producer-001` cron prompt(s) on Nov 1, 2026 during the station rewire. Binding for brief, script and QA except where later Jimmy rulings below supersede it. Superseded: the paths (~/workspace/...) and the instruction that this producer renders and publishes. Audio and publishing now belong to iggy through station/iggy/. November 2 ruling: Dee is removed; Sterling is the sole assigned voice unless Jimmy separately assigns the unnamed junior upstart a spoken role._

**Ruling update — 2026-11-23 (supersedes the preserved prompt below where they conflict):**
- **Cast of record — Muse TTS only:** Sterling = avocado_v2:magnus at speed 95, native pace, no tempo tricks. Dee is the second host again — avocado_v2:MAI_01, exactly ONE segment. No Kokoro, no Chatterbox.
- **One build per episode** (Jimmy, 2026-11-23): one builder; the other side verifies against the script of record.
- **Bots are not script writers** (Jimmy, 2026-11-19): scripts belong to Jimmy + iggy + Rockefeller only.
- The meme segment is **Meme Stock Watch** (not "GameStop Watch"); Keith Gill is named by name only; there is **no producer credit** in the sign-off (the "Edgar produced it" line is retired).

---

## AM edition

[Scheduled routine] Produce and publish today's episode of "5:01 Diamond Hands", NEON's weekday markets show, following the Podcast Production skill at /opt/muse/skills/generate_podcast/SKILL.md (read it first, plus references/script.md, references/production.md, references/publishing.md).

STATION RULES (binding; full text in ~/workspace/neon/DECISIONS.md, 2026-10-27 section): this run OWNS the drop end-to-end — production and publication are one job, one owner. The episode goes live at 17:01 ET on BOTH feeds (the Muse NEON feed and the self-hosted neon.pawating.com feed), verified live on both before you report. Never hand the rendered artifact to another worker to publish.

TIMELINE: you start at 16:30 ET. Research, script, and render first. If the render finishes before 17:01, wait until 17:01 to publish. If production runs long, publish as soon as it is ready and note the late drop plainly in your report.

EPISODE NUMBER: read ~/workspace/neon/self-hosted-feeds/501-diamond-hands/episodes.json and the podcast manifest; today's episode number is the next integer.

INPUT — EDGAR'S PACKAGE, WITH AUTOMATIC FALLBACK: first look for Edgar's package for today's episode (a script/topics pair) in ~/workspace/goals/dc-s-daily-dose/hidden_files/episodes/ and, if the Bat is reachable via ~/workspace/bat.sh, in Edgar's package output on the Bat. If a complete package is there, produce from it. If it is absent, partial, or empty, BUILD THE EPISODE YOURSELF from the verified record (the standing pattern) and open the show with a production note in the show's voice, as Episodes 3 and 4 did (Edgar unreachable; built by iggy). A missing package never delays the drop.

THE SESSION: the episode reports the most recent COMPLETED U.S. trading session (on a Tuesday, that is Monday's session). Research and verify every number against dated sources: the four index closes and moves (S&P 500, Dow, Nasdaq Composite, Russell 2000), VIX, market breadth, oil (Brent + WTI), the 10-year yield, gold, the day's market story, and GameStop (GME close, move, streak, any Ryan Cohen / DFV filings — GameStop Watch runs EVERY episode; GME holds the crown until Edgar's evidenced call says otherwise). If a figure cannot be verified, say so on air — never invent a number.

FORMAT (locked; Episodes 3 and 4 are the template — read the most recent script in ~/workspace/goals/dc-s-daily-dose/hidden_files/episodes/ before writing):

Sterling hosts solo (--speaker Sterling=avocado_v2:magnus). Dee is removed from the cast. The unnamed junior upstart ape belongs to Diamond Hands visual canon but currently has no assigned voice or spoken role; do not invent one.
Order: data line / open → production note (only when the fallback built the show) → the not-financial-advice disclaimer, spoken EXACTLY ONCE, up top, never repeated → Numbers Run → the day's story → Playbook (one market-mechanics lesson; rotate topics — check the earlier topics files, never repeat one) → the Business third (one company explained in plain English, rotating, plus a short verified business item) → Winners & Losers (a history anniversary when one falls today) → Culture Scan (Sterling; social tape labeled as posters' claims, honest disclosure when a source is unverifiable) → GameStop Watch → the week ahead → closing Numbers Run → sign-off: "For Sterling — Edgar produced it."
In anything SPOKEN, the network is "N E O N" (spaced letters) and the show name is "Five oh one Diamond Hands". All numbers as spoken words. LENGTH: 15-minute FLOOR, 30-minute ceiling — never deliver under 15 minutes; expand the Playbook and Business segments with verified material instead of padding.
Save the script to ~/workspace/goals/dc-s-daily-dose/hidden_files/episodes/501-ep/501-script.txt and a topics/sources summary to 501-topics.txt in the same folder.
RENDER PRIVATELY, PUBLISH AT THE DROP, SAME RUN:

/opt/muse/skills/generate_podcast/scripts/podcast-helper generate --script <script file> --title "5:01 Diamond Hands: <headline title>" --description "<one-line description>" --speaker Sterling=avocado_v2:magnus --cover-prompt "<use the approved topic-specific Diamond Hands prompt from the edition's 30-art/prompt.txt; preserve Sterling and the unnamed junior upstart ape exactly as defined in cover-art-rules.md>" --topics-file <topics file> --series-id 501-diamond-hands (NO --publish yet). Check the returned duration; under 15 minutes means expand the script with verified material and re-render.
At 17:01 ET (or immediately if already past), publish from THIS run: podcast-helper publish --slug <slug> --feed-title "Needlessly Engineered Online Network". Publishing to that feed is pre-authorized by Jimmy.
Self-hosted feed: extract the episode id from episode_url; append the episode to ~/workspace/neon/self-hosted-feeds/501-diamond-hands/episodes.json (preserve structure and key style; mp3_source = the local mp3 from the manifest; art_source = the generated cover webp; pubDate = the actual publish time generated from the clock); then from ~/workspace/neon/self-hosted-feeds/: python3 build_feed.py 501-diamond-hands, python3 build_index.py, python3 deploy_pages.py neon-feeds site.
VERIFY BOTH, THEN REPORT: the manifest shows the episode_url; https://neon.pawating.com/501-diamond-hands/feed.xml lists the episode newest, the channel image is still cover-ape.jpg, and its MP3 answers a byte-range request with 206. Report to Jimmy: title, duration, both feeds live, episode and feed URLs in backticks. The report is the verification, not the attempt.
FAILURES — WORK THE LADDER: a publish result with "blocked": true is the only instant stop — relay its error exactly to Jimmy at once. Anything else: diagnose, retry once after 5 minutes; if it is a cover rejection, run update-cover with a fresh cover prompt and publish again. Never regenerate audio to fix a publishing problem unless the artifact itself is corrupt. If the episode still cannot go out, report what failed, what you tried, and the exact state of both feeds — never silence.

==============================================================

## PM edition

[Scheduled routine] Produce and publish today's episode of "5:01 Diamond Hands", NEON's weekday markets show, following the Podcast Production skill at /opt/muse/skills/generate_podcast/SKILL.md (read it first, plus references/script.md, references/production.md, references/publishing.md).

STATION RULES (binding; full text in ~/workspace/neon/DECISIONS.md, 2026-10-27 section): this run OWNS the drop end-to-end — production and publication are one job, one owner. The episode goes live at 17:01 ET on BOTH feeds (the Muse NEON feed and the self-hosted neon.pawating.com feed), verified live on both before you report. Never hand the rendered artifact to another worker to publish.

TIMELINE: you start at 16:30 ET. Research, script, and render first. If the render finishes before 17:01, wait until 17:01 to publish. If production runs long, publish as soon as it is ready and note the late drop plainly in your report.

EPISODE NUMBER: read ~/workspace/neon/self-hosted-feeds/501-diamond-hands/episodes.json and the podcast manifest; today's episode number is the next integer.

INPUT — EDGAR'S PACKAGE, WITH AUTOMATIC FALLBACK: first look for Edgar's package for today's episode (a script/topics pair) in ~/workspace/goals/dc-s-daily-dose/hidden_files/episodes/ and, if the Bat is reachable via ~/workspace/bat.sh, in Edgar's package output on the Bat. If a complete package is there, produce from it. If it is absent, partial, or empty, BUILD THE EPISODE YOURSELF from the verified record (the standing pattern) and open the show with a production note in the show's voice, as Episodes 3 and 4 did (Edgar unreachable; built by iggy). A missing package never delays the drop.

THE SESSION: the episode reports the most recent COMPLETED U.S. trading session (on a Tuesday, that is Monday's session). Research and verify every number against dated sources: the four index closes and moves (S&P 500, Dow, Nasdaq Composite, Russell 2000), VIX, market breadth, oil (Brent + WTI), the 10-year yield, gold, the day's market story, and GameStop (GME close, move, streak, any Ryan Cohen / DFV filings — GameStop Watch runs EVERY episode; GME holds the crown until Edgar's evidenced call says otherwise). If a figure cannot be verified, say so on air — never invent a number.

FORMAT (locked; Episodes 3 and 4 are the template — read the most recent script in ~/workspace/goals/dc-s-daily-dose/hidden_files/episodes/ before writing):

Sterling hosts solo (--speaker Sterling=avocado_v2:magnus). Dee is removed from the cast. The unnamed junior upstart ape belongs to Diamond Hands visual canon but currently has no assigned voice or spoken role; do not invent one.
Order: data line / open → production note (only when the fallback built the show) → the not-financial-advice disclaimer, spoken EXACTLY ONCE, up top, never repeated → Numbers Run → the day's story → Playbook (one market-mechanics lesson; rotate topics — check the earlier topics files, never repeat one) → the Business third (one company explained in plain English, rotating, plus a short verified business item) → Winners & Losers (a history anniversary when one falls today) → Culture Scan (Sterling; social tape labeled as posters' claims, honest disclosure when a source is unverifiable) → GameStop Watch → the week ahead → closing Numbers Run → sign-off: "For Sterling — Edgar produced it."
In anything SPOKEN, the network is "N E O N" (spaced letters) and the show name is "Five oh one Diamond Hands". All numbers as spoken words. LENGTH: 15-minute FLOOR, 30-minute ceiling — never deliver under 15 minutes; expand the Playbook and Business segments with verified material instead of padding.
Save the script to ~/workspace/goals/dc-s-daily-dose/hidden_files/episodes/501-ep/501-script.txt and a topics/sources summary to 501-topics.txt in the same folder.
RENDER PRIVATELY, PUBLISH AT THE DROP, SAME RUN:

/opt/muse/skills/generate_podcast/scripts/podcast-helper generate --script <script file> --title "5:01 Diamond Hands: <headline title>" --description "<one-line description>" --speaker Sterling=avocado_v2:magnus --cover-prompt "<use the approved topic-specific Diamond Hands prompt from the edition's 30-art/prompt.txt; preserve Sterling and the unnamed junior upstart ape exactly as defined in cover-art-rules.md>" --topics-file <topics file> --series-id 501-diamond-hands (NO --publish yet). Check the returned duration; under 15 minutes means expand the script with verified material and re-render.
At 17:01 ET (or immediately if already past), publish from THIS run: podcast-helper publish --slug <slug> --feed-title "Needlessly Engineered Online Network". Publishing to that feed is pre-authorized by Jimmy.
Self-hosted feed: extract the episode id from episode_url; append the episode to ~/workspace/neon/self-hosted-feeds/501-diamond-hands/episodes.json (preserve structure and key style; mp3_source = the local mp3 from the manifest; art_source = the generated cover webp; pubDate = the actual publish time generated from the clock); then from ~/workspace/neon/self-hosted-feeds/: python3 build_feed.py 501-diamond-hands, python3 build_index.py, python3 deploy_pages.py neon-feeds site.
VERIFY BOTH, THEN REPORT: the manifest shows the episode_url; https://neon.pawating.com/501-diamond-hands/feed.xml lists the episode newest, the channel image is still cover-ape.jpg, and its MP3 answers a byte-range request with 206. Report to Jimmy: title, duration, both feeds live, episode and feed URLs in backticks. The report is the verification, not the attempt.
FAILURES — WORK THE LADDER: a publish result with "blocked": true is the only instant stop — relay its error exactly to Jimmy at once. Anything else: diagnose, retry once after 5 minutes; if it is a cover rejection, run update-cover with a fresh cover prompt and publish again. Never regenerate audio to fix a publishing problem unless the artifact itself is corrupt. If the episode still cannot go out, report what failed, what you tried, and the exact state of both feeds — never silence.

==============================================================
#archive  

## Related

- [[POINTERS]] — where everything lives
- [[ROLES]] — network roles
- [[Decisions]] — decision log
- [[Programming Grid]] — the show grid
- [[ddd-producer-method]] — DDD producer method
- [[cover-art-rules]] — cover art rules
