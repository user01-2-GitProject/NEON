# Copilot instructions — NEON website repo

This repo is the public website for the Needlessly Engineered Online Network
(needlesslyengineeredonlinenetwork.com): a static Vite + React + TypeScript
site under `site/`, deployed on Vercel. Podcast feeds are proxied from the
network's own feed host through `site/vercel.json` rewrites.

## Working rules

- Keep changes small and focused. One concern per pull request.
- Verify before you finish: run the project's existing build/checks and say
  in the PR what you ran and what passed.
- PR descriptions state what changed, why, and how it was verified. No
  internal process notes, priority lists, or governance detail.
- Never edit generated or vendored files by hand; change the source and
  regenerate.
- Do not change deploy config (`site/vercel.json`, hosting settings) unless
  the task explicitly calls for it.

## Brand

- Palette of record: Cream #F9F2E2, Needlessly Navy #183341, Slate #3D5A7E,
  Antique Gold #A8895E. The old burgundy/gold pair (#5A1414 / #FFB612) is
  RETIRED — never use it.
- Display type is Playfair Display; body text is Newsreader.
- Public copy never names the owner's town or location. Keep it that way.
- The network's home on the web is needlesslyengineeredonlinenetwork.com.
