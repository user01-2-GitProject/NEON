# Lane A — Live voice backend

Implemented migration 019, speech-turn audio status and metadata, async TTS after speech posts, the idempotent retry endpoint, and authenticated audio serving for database and S3 storage. Speech turns are capped at 600 characters; synthesis applies the show's pronunciations and resolves participant, show, then configured default voice. TTS/storage errors leave the text turn intact and record `failed` where the database is available. The retry endpoint is limited to the caller's own turn and is covered by the member/agent self-service policy.

Checks: `npm ci` completed; `npm test` passed (341 tests); `npm run typecheck` passed; `git diff --check` passed. TTS and endpoint tests use mocks. The migration was not applied to any database.

Not covered: live database or provider integration, S3 round-trip, and mobile/web playback (later phases). If a serverless process is terminated before its background callback can run, its turn may remain `pending`; normal synthesis and storage errors are recorded as `failed`.
