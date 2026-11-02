# MOVED — Nov 1, 2026 reorganization (Jimmy's order)

Everything that used to sit loose in `~/Projects/neon/` now lives under `station/`. Nothing was deleted. Copies taken from agent profile folders left the originals in place. Old absolute paths inside historical evidence files (JSON manifests, `build_*.py`, `transcribe_existing.py`) were **not** rewritten, to preserve provenance. Use this map to find them.

| Old path | New path |
|---|---|
| `deliverables-2026-10-31/` | `station/reports/analytics/2026-10-31/` |
| `deliverables-2026-11-01/` | `station/reports/analytics/2026-11-01/` |
| `halloween-special-2026-10-31/` | `station/specials/2026-10-31-halloween/` |
| `pm-2026-10-30-review/` | `station/reports/reviews/2026-10-30-dh-pm-review/` |
| `production-review-2026-10-30/` | `station/reports/reviews/2026-10-30-production-review/` |
| `writer-routine-2026-11-01/pm-review-v1/` | `station/reports/reviews/2026-11-01-writer-dh-pm-review-v1/` |
| `writer-routine-2026-11-01/ddd/` | `station/shows/ddd/2026-11-01-daily/20-script/` |
| `writer-routine-2026-11-01/STYLE-AND-INTAKE.md` | `station/development/writer-notes/STYLE-AND-INTAKE-2026-11-01.md` |
| `playbook-bank-2026-11-01/` | `station/development/diamond-hands-playbook-bank/2026-11-01/` |
| `sports-cards-concept/` | `station/development/mint-condition/` |
| `writer-001-first-pilot/` | `station/development/fraud-folly-pilot/` |
| `new-shows/` | `station/development/test-shows/` |
| `video-brand/` | `station/development/video-brand/` |
| `IDEAS.md`, `IDEA.md` | `station/development/` |
| (copy) `~/.hermes/profiles/producer-002/workspace/show/2026-11-01/` | `station/shows/ddd/2026-11-01-daily/10-research/` |
| (copy) `~/.hermes/profiles/writer-001/deliverables-2026-11-01/` | `station/shows/ddd/2026-11-01-daily/20-script/writer-deliverables/` |
| (copy) `~/.hermes/profiles/images-001/deliverables-2026-11-01/*.png` | `station/shows/ddd/2026-11-01-daily/30-art/` |
| (copy) `~/.hermes/profiles/images-001/deliverables-2026-10-31/neon-*` | `station/development/brand-assets/2026-10-31/` (Pawating files left with images-001; Pawating is Codex's lane) |
| all cron `jobs.json` (pre-rewire backups) | `~/.hermes/profiles/n-e-o-n-president/backups/cron-20261101-reorg/` (configs never leave the Rig) |
