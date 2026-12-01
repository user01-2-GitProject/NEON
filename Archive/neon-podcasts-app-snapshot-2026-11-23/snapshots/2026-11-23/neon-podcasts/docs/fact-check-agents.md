# Fact-check council

The fact-check process has two layers. `generateEpisode` runs three free OpenRouter checkers and stores notes in `runs.fact_check.automatic`. The council then records separate Claude, Codex, and Muse votes. A result passes only after all three have submitted clean votes; an unresolved flag or a checker that still disputes a Lead dismissal keeps the result failed.

## Database and agent credentials

Apply `db/migrations/016_fact_check.sql` and `db/migrations/017_agent_tokens.sql` before deploying these routes. Do not run production migrations without Jimmy's approval. Agent tokens are generated per show; only a SHA-256 hash is stored:

```sh
node scripts/create-agent-token.mjs <show-uuid>
```

The command prints the `npt_…` token once. Store it as `NEON_TOKEN` on the Rig. Revoke it by setting its `agent_tokens.revoked_at` timestamp. A token can access only its associated show(s).

## Council runner

Run `node scripts/fact-check-council.mjs` with:

- `NEON_BASE_URL` — base URL of the Podcasts app.
- `NEON_TOKEN` — a show-scoped agent token.
- `CODEX_CMD` — optional Codex executable path; defaults to `codex`.
- `CLAUDE_CMD` — optional Claude Code executable path; defaults to `claude`.
- `MUSE_INPUT_DIR` and `MUSE_OUTPUT_DIR` — Muse's shared handoff folders.
- `POLL_INTERVAL_MS` — optional poll delay; defaults to 120000.
- `NEON_TRUSTED_SOURCES` — optional newline-separated vetted sources shared with every checker.

The runner asks Codex (Quickdraw) and Muse (Scholar) to review the same briefing snapshot and trusted source list. Claude Code (Lead) reviews their notes, then each checker gets a final chance to keep or withdraw its flags. Each final vote is posted separately so the API can preserve disagreements. `SIGINT` stops polling and terminates active checker processes.

## API contract

Both routes require `Authorization: Bearer npt_…`.

`GET /api/council/pending` returns an array of `{ episode_id, run_id, script, briefing_snapshot }` for authorized shows. A show-scoped token may filter with `?show_id=<uuid>`.

`POST /api/episodes/:id/fact-check` accepts up to eight notes:

```json
{
  "model": "codex",
  "added_sources": ["https://example.org/source"],
  "notes": [
    {
      "kind": "error",
      "severity": "major",
      "message": "The briefing gives a different date.",
      "excerpt": "The event occurred in 2020."
    }
  ]
}
```

`model` must be `claude`, `codex`, or `muse`. `kind` must be `error`, `unsupported`, `outdated`, or `context`; `severity` is optional and may be `minor` or `major`. Empty `notes` records a clean vote. The response is `{ "ok": true, "merged": <FactCheck> }`.

The merged record keeps automatic notes separate from council notes and votes. A final grade has this shape:

```json
{
  "score": "A",
  "tags": ["topic:Show title", "format:podcast"],
  "error_types": [],
  "caught_by": { "quickdraw": 0, "scholar": 0, "free_models": 0 },
  "notes": "No unresolved flags."
}
```

Added sources returned by a checker are recorded on its note. Claude must review those sources before relying on them. The current runner gives all checkers the configured trusted sources and does not treat unlisted additions as evidence.
