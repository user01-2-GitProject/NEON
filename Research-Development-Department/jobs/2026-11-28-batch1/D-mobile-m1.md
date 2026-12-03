# Lane D — Mobile M1: API data layer
Worktree: ~/Projects/neon-mobile-m1  (branch codex/mobile-m1-api, off origin/main)
Read first: ~/NeedlesslyEngineeredOnlineNetwork/Research-Development-Department/mobile-redesign-plan.md (M1 section + acceptance criteria) and COMMON.md.
- Mobile app (mobile/) reads shows/episodes from the NEON JSON API (/api/browse, /api/following, /api/shows, /api/me) instead of RSS; RSS stays as import-only.
- Add or adjust read-only API routes only if the plan says they're missing. NO new migrations.
- No visual redesign yet (that's M2). Keep the current screens working on the new data.
- Tests for the API client. Run mobile typecheck. Draft PR, report to reports/D.md.
