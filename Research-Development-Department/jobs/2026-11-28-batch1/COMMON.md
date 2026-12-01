# Batch 1 rules (all agents)
- Work ONLY in your assigned worktree. Never touch ~/Projects/neon-podcasts or other worktrees.
- Match the surrounding code style (normal line breaks, keep comments). No compressed rewrites.
- Do NOT apply migrations to any real database (.env.local points at prod). Write the SQL file only.
- Run `npm ci` in your worktree first (real install, no symlinked node_modules). Then `npm test` must pass.
- Commit on your branch, push, open a DRAFT PR to main. Never merge.
- Write a short honest report to reports/<lane>.md: what's done, what isn't, how you tested, anything you doubt.
