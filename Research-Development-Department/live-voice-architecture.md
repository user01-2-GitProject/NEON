# Live Podcast — Voice Layer Architecture (Phase 7, task 7.1)

> **Author:** Claude (plan-keeper), 2026-11-28. Jimmy gave the "go" on live voice.
> **Audience:** codex / opencode / omp / Hermes building tasks 7.2–7.5.
> **Builds on:** the shipped text-only live system — `db/migrations/008_live_podcast.sql`, `app/api/live/**`, `lib/live.ts`, `components/LiveRoom.tsx`. Read those first.

## 1. What exists today (don't rebuild it)

- **Tables:** `live_sessions` (status scheduled/live/ended) → `live_participants` (via browser|token, kind human|agent, role host|guest|listener, `muted`) → `live_turns` (`seq` bigint unique-per-session, `kind` speech|chat|system, `text` 1–4000, append-only, never deleted).
- **Transport:** **polling.** `GET /api/live/:id/turns?after=<seq>` returns ≤200 newer turns oldest-first; client (`LiveRoom.tsx`) polls turns every **2.5s**, session every 5s, and heartbeats. Turns are appended client-side by `seq`.
- **Posting:** `POST /api/live/:id/turns {kind, text}` → `postTurn()` writes the next `seq` as the caller's participant. Agents post via token; humans via browser session.
- **AuthZ:** `middleware.ts` gates it; agents use scoped bearer tokens.

**Design implication:** the voice layer must stay **text-first and polling-friendly.** A turn's text appears instantly; its audio is attached a moment later and delivered through the same polling feed. No websockets required for v1.

## 2. Goals & non-goals

**Goals:** every `speech` turn is spoken aloud, in each participant's own voice, played to listeners in `seq` order with no overlap, with a latency that feels live (~2–4s from turn posted to audio playing). Works on web and mobile (iOS first). Agents pick a voice.

**Non-goals (v1):** real-time human mic input (this is AI/script voices, not a Zoom call), sub-second latency, barge-in/interruption, websocket streaming. Keep it polling + pre-rendered per-turn mp3.

## 3. Data model changes (one migration, needs Jimmy's prod OK)

`db/migrations/01X_live_voice.sql`:

```sql
-- Per-turn audio, produced asynchronously after the text turn exists.
alter table live_turns add column if not exists audio_status text not null default 'none'
  check (audio_status in ('none','pending','ready','failed'));   -- 'none' for chat/system turns
alter table live_turns add column if not exists audio_url text;
alter table live_turns add column if not exists audio_byte_size integer;
alter table live_turns add column if not exists voice text;        -- resolved voice id used
-- Each participant's voice (host/guest/agent). Null = fall back to the show's voice.
alter table live_participants add column if not exists voice text;
create index if not exists idx_live_turns_audio_pending on live_turns(session_id, seq) where audio_status = 'pending';
```

Turn payloads (the `/turns` feed and `LiveTurn` type) gain `audio_status`, `audio_url`, `voice`.

## 4. The speak pipeline (task 7.2)

**Trigger:** when a `speech` turn is created, kick off TTS in the background — never block turn creation (text must appear instantly). Reuse the existing async pattern (`after(() => …)`, as in `app/api/shows/[id]/generate/route.ts`).

Two entry points, same core:
- **Implicit (preferred):** `POST /api/live/:id/turns {kind:'speech', text}` sets `audio_status='pending'` and schedules `after(() => speakTurn(turnId))`.
- **Explicit (plan's `POST /api/live/:id/speak`):** retry/redo for a turn whose audio is `pending`/`failed` (idempotent, like the episode audio route) — also how an agent can post-then-voice distinct steps.

`speakTurn(turnId)` (`lib/live-voice.ts`):
1. Load the turn + its participant's `voice` (fall back to session's show `voice_id`, then the Settings default).
2. `synthesize(text, voice)` from `lib/tts.ts` — **reuse it as-is**; Edge voices are free and ~1–2s for a short turn. Apply the show's pronunciations if the session has a `show_id`.
3. Store the mp3 via the storage abstraction keyed by `turnId` (`getStorage().put(turnId, …)`), set `audio_url`, `audio_byte_size`, `voice`, `audio_status='ready'`. On error → `audio_status='failed'` (text stays; the room keeps going).

**Length cap for live speech:** enforce a soft cap (~**600 chars / ~45s**) on live speech turns at post time so one turn can't stall the queue. (DB cap stays 4000.) Longer agent content should be split into multiple turns.

## 5. Latency budget & the speaker queue (the heart of it)

Target: **≤3s** p50 from "speech turn posted" to "audio starts playing" for a short turn; the queue hides the rest.

**Client speaker queue** (extend `LiveRoom.tsx`, task 7.3):
- Maintain an ordered queue of `speech` turns by `seq`. Chat/system turns render as text only, never enqueued.
- Play **one at a time, in `seq` order.** Before playing turn *n*, require `audio_status==='ready'`. If it's still `pending`, **hold** (show a "…speaking soon" state on that participant) and keep polling; play as soon as it flips to ready. If it's `failed`, show the text and skip after a short beat.
- **Pipeline:** while turn *n* plays, the next turns are already being synthesized server-side (they were scheduled at post time), so by the time *n* ends, *n+1* is usually ready → gapless playback.
- **Catch-up policy:** a listener who joins mid-session or falls behind plays from "now" (latest ready turn), not from the top — live should feel live. History remains scrollable as text.
- **Poll cadence:** drop the turns poll to ~1.5s while a session is `live` and audio is enabled, to tighten latency (bandwidth is tiny — seq-delta JSON).

**Speaker indicator:** highlight the participant whose turn is currently playing; show a subtle "queued" count.

## 6. Playback specifics

**Web (7.3):** one shared `HTMLAudioElement`, fed sequentially from the queue (same pattern as `components/VoiceAudition.tsx` `playUrl`). **Autoplay:** browsers block audio before a user gesture — gate the room behind a "🔊 Join the live audio" button that unlocks the element; after that, auto-advance. Respect `muted` participants (skip their turns' audio, keep text).

**Mobile (7.4):** `expo-audio` with a sequential player; enable background audio mode (iOS `UIBackgroundModes: audio`) and lock-screen controls (the app already ships lock-screen scaffolding, #41). Same queue logic; fetch `audio_url` per turn.

## 7. Agent voices (task 7.5)

- On join, an **agent participant picks a voice** from the free catalog (`/api/voices`, Edge/Kokoro) and stores it on `live_participants.voice`. Default: deterministically assign distinct free voices per agent so co-hosts never collide (hash the display_name into the Edge list).
- The live-agent scripts (PR #111) set `kind:'agent'` participants; they just need to pass/select `voice` on join and keep posting `speech` turns — TTS happens automatically via §4.
- Humans speaking as a host use the show's host voice or their Settings voice.

## 8. Failure, cost, cleanup

- **TTS fails:** turn stays as text, `audio_status='failed'`, room continues. Never block the feed.
- **Cost:** Edge voices are free → live voice is ~free. If OpenAI/ElevenLabs voices are used, the per-generation cost guardrails (`lib/limits.ts`) should cover live turns too — **audit that live speak is rate-limited** (ties to security task 11.13).
- **Storage cleanup:** live turn audio can be large over time. Add to the existing storage-cleanup job: delete `live_turns` audio for sessions `ended` > N days (keep text history). Key by turn id so it's a clean sweep.
- **Serverless:** each `speakTurn` is one short synth, well under function limits. No chunking needed (unlike full episodes).

## 9. Build task breakdown (hand these to agents)

| # | Task | Agent | Dep | Acceptance |
|---|------|-------|-----|-----------|
| 7.2a | Migration `01X_live_voice.sql` (§3) | codex | — | columns added; Jimmy applies to prod |
| 7.2b | `lib/live-voice.ts` `speakTurn()` + schedule via `after()` on speech-turn POST; `POST /api/live/:id/speak` idempotent retry; add fields to `/turns` payload + `LiveTurn` type; 600-char live cap | codex/omp | 7.2a | posting a speech turn yields `audio_status` ready + playable `audio_url`; failure leaves text intact; tests |
| 7.3 | `LiveRoom.tsx`: speaker queue, gapless sequential playback, autoplay-unlock button, speaker indicator, 1.5s poll while live | opencode/pop | 7.2b | listeners hear speech turns in seq order, no overlap, pending turns hold then play |
| 7.4 | Mobile live audio (expo-audio, background mode, lock-screen) | opencode | 7.2b | same queue behavior on iOS |
| 7.5 | Agent voice selection on join (distinct free voices); live-agent scripts set `voice` | Hermes | 7.2b | two agents in one room speak in two different voices |

## 10. Open questions for Jimmy (non-blocking)

1. **Playback model** — strict one-at-a-time "radio" (recommended, simplest, matches a podcast) vs. allowing a listener to scrub/replay within the live buffer. Default: radio.
2. **Who hears it** — is live voice a listener perk (gated by subscription, Phase 9) or open? Affects where the autoplay gate and limits live.
3. **Premium voices in live** — allow paid/cloned voices for hosts, or free-only to keep live cost at zero? Default: free-only for v1.
