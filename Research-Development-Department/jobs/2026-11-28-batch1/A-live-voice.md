# Lane A — Live voice backend (Phase 7.2a + 7.2b)
Worktree: ~/Projects/neon-live-voice  (branch codex/live-voice-backend, off origin/main)
Read first: ~/NeedlesslyEngineeredOnlineNetwork/Research-Development-Department/live-voice-architecture.md (esp. §9 acceptance criteria) and COMMON.md next to this file.
1. 7.2a: migration `db/migrations/019_live_voice.sql` (number 019 — 018 is reserved for the fact-check branch). Audio fields on live_turns, voice on live_participants, per the doc. Idempotent (`if not exists`).
2. 7.2b: `lib/live-voice.ts` `speakTurn()`; async TTS kicked off on the speech-turn POST (do not block the response); `POST /api/live/:id/speak` retry endpoint. Reuse lib/tts. Timeouts on every external call; failures recorded on the turn, never left hanging.
3. Tests for speakTurn + the endpoints (mock TTS). Draft PR, report to reports/A.md.
