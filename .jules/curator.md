# Curator journal — dependency & maintenance learnings (critical only)

## 2026-11-16 - Stale duplicate source tree at the repo root
**Learning:** The repo has two copies of the app source: the live `site/src/` (built by Vite, deployed from Vercel root `site`) and a stale `src/` at the repo root, frozen 2026-11-13 — its `App.tsx` (72,335 B) and `data/stats.ts` (Nov 12 snapshot) lag the live copies (76,873 B; Nov 15 snapshot with TuneIn fields). Nothing references the root copy: no `../src` import anywhere, `site/tsconfig.app.json` includes only `site/src`, Vite inputs are `site/` HTML files, and the root copy cannot build standalone (no `main.tsx`, `index.css`, `assets/`, or `package.json` at root). Edits to the wrong copy silently do nothing.
**Action:** Before editing a source file, confirm which copy the build consumes (`site/` is the build root); delete the root `src/` tree (PR: remove stale duplicate source, 2026-11-16) and treat any future root-level duplicate as dead on sight.

## 2026-11-17 - Case-variant duplicate directory (.Jules vs .jules)
**Learning:** Palette's journal lived in `.Jules/palette.md` (capital J) while the other nine persona journals live in `.jules/` (lowercase). Two directories differing only by case collide on case-insensitive checkouts and strand any agent told to read the lowercase path. No repo doc referenced either path, so the capital-J copy was an accident, not a convention.
**Action:** Treat any future case-variant duplicate directory as dead on sight: keep the lowercase `.jules/` copy, delete the other, and flag in the PR body that a scheduler outside the repo may still point at the old path.
