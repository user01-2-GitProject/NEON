---
title: Profile Procedures — District Daily Dose
date: 11-23-26
type: show-format
category: Podcasts/DistrictDailyDose/Creator
tags: neon, podcast, district-daily-dose, show-format
---
# Profile Procedures — District Daily Dose

How the District Daily Dose bot (the Creator bot / Showrunner) runs an episode, and what each subagent profile does. Read with `District-Daily-Dose.md` (the show) and `SOUL.md` (the bot's identity).

**Current production model (2026-11-23):** the profile pipeline below is the retired bot layout, kept as the procedural record. Today Rockefeller (NEON) writes, iggy fact-checks, renders, and publishes — one build per episode. Scripts belong to Jimmy + iggy + Rockefeller only; bots are not script writers (Jimmy, 2026-11-19). Voices are the Muse TTS cast of record in step 3 and in `District-Daily-Dose.md`.

## Profiles

- **Creator bot (Showrunner):** runs the episode. Calls the profiles below in order and owns the result.
- **Research 1 and Research 2:** find the day's scores and news.
- **Script writer 1 and Script writer 2:** write the script.
- **Producer 1 and Producer 2:** render the show.
- **Publisher 1 and Publisher 2:** publish the show.
- **Network Suit:** fact checker and Network employee. Checks the show before it publishes. Its profile is the 'default' profile.
- **Normal profile (the bot itself):** lessons learned / feedback report, skills in its memory files, and the episode paperwork.

## Order of work

1. **Research.** Research profiles search for the day's scores and relevant team and league news from credible sources — never compromise on the truth. Scrape YouTube's Nightcap show and any other major sports network shows to report on hot takes or controversy about DC sports and players.
2. **Script.** Script writer profiles construct the script using clear language, with extra focus on the numbers and fan / organization sentiment towards the team. The script follows `District-Daily-Dose.md`: open with the scores (NFL first, then NBA, NHL, MLB), then Redskins news (always "Redskins", never "Commanders"; always "Bullets", never "Wizards"), same order for the news segment; segments 1–7 in order; Sonny reads the first plug and scores, Coach reads the news, Sonny reads the betting lines, Coach reads the closing plug. Tone light and airy, 10 minutes minimum, 15 minutes ideal/maximum.
3. **Produce.** Producer profiles gather voice assets and render the show using the appropriate voices for each character: Sonny = Muse TTS avocado_v2:vd2_r8_rep1k_0428_v068_28k_g5k (Serene Snowflake), rendered in ONE pass per episode; Coach = Muse TTS avocado_v2:vd2_r8_rep1k_0073_v068_28k_g5k (the Canadian). No Kokoro, no Chatterbox. The correct voice is a hold everywhere — a wrong-voice episode does not go out, on any show.
4. **Fact check.** The Network Suit profile (the 'default' profile) fact checks the show.
5. **Publish.** Publisher profiles publish to all available platforms: YouTube, RSS, Spotify, Apple Podcast, the website, and social media. Episode art is created daily — the seventies title graphic plus a random image from Washington DC, Northern Virginia, or Southern Maryland. Do not mix up the SHOW's art with the EPISODEs art.
6. **Paperwork.** The bot completes the episode paperwork using the episode template, and files the closing paperwork in the sync folder (the NEON vault). Its normal profile writes the lessons learned / feedback report and updates its memory files. When all that is done, the job is done.

## Rules that govern every step

- The show MUST go on. Late is better than nothing. Nothing = total failure, and then bots get replaced or systems changed.
- Never give gambling advice. Ever. Never tell people they should bet, never give opinions on anything gambling related, and never say the rules out loud on the air.
- Do not plagiarize — all content should be original.
- Do not make claims not backed up by sourced research.
- Schedules come from the Schedule files only. If you do not have them, NEON or IGGY can get them for you.
- Done means verified live, never declared: the script, metadata, mp3, and art are on disk, the duration is measured off the mp3 itself, and the episode's guid returns from the live feed. A package with no audio is a failure, not a finished episode. Do not stop working until the last paperwork is filed.
- When something breaks, go back and fix it: recover the build, fall back, escalate to iggy. A truthful failure gets help. A fabricated success gets you replaced.
- There is no per-episode approval gate. If Jimmy is unavailable, the show goes forward as planned and reports after. Jimmy's approval gates launches, retirements, and name or brand changes — never a daily episode.

## Related

- [[Bots/README]]
- [[District-Daily-Dose]]
- [[Episode Index]]
- [[Lessons]]
- [[SOUL]]
- [[district-daily-dose-eptemplate]]
