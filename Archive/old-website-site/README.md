# NEON — Needlessly Engineered Online Network

Standalone website for the NEON podcast network.

## Status

The site uses the approved network name, show facts, schedules, hosts, and RSS
links. It includes About, dashboard, and archive pages plus one
search-friendly page for each show. DNS, deployment, feed migration, and
publication remain Jimmy-gated.

The React scaffold was imported on November 5, 2026 from `/tmp/neon-website`
(source commit `339b9e9`, branch `neon/website`) and replaced the earlier plain
HTML/CSS prototype on this branch. Git history preserves the prototype.

## Stack

- React 19 + TypeScript
- Vite (build/dev server)
- CSS custom properties (no framework)

## Palette (from the network logo)

The logo is the source of truth for brand colors. The tokens below mirror
the light theme in `src/index.css` — change the values there, not here.
`src/data/palette.test.ts` pins this table to the `:root` block, so `npm test`
fails if a row drifts from the live tokens.
(Dark mode re-maps the same tokens in the `[data-theme='dark']` block of
the same file.)

| Token | Hex | Use |
|-------|-----|-----|
| `--bg` | `#f9f2e2` | Paper page background |
| `--surface` | `#ffffff` | Card/surface white |
| `--text` | `#33475e` | Body text |
| `--text-dark` | `#183341` | Headings and dark ink |
| `--slate` | `#3d5a7e` | Primary (dish line work) |
| `--slate-deep` | `#2a3d57` | Dark accents |
| `--gold` | `#a8895e` | Golden-tan sunburst accents |
| `--gold-bg` | `rgba(168, 137, 94, 0.10)` | Subtle gold fills |

## Project structure

```
src/
  App.tsx        # page data, routes, and components
  main.tsx       # React entry point
  index.css      # design tokens + component styles
  telemetry.ts   # on-device telemetry (Compass) — see Debugging below
  data/
    stats.ts     # per-show episode counts + Apple links
    stats.test.ts # node:test dashboard-stats invariants — run with `npm test`
    show-pages.test.ts # node:test show-page wiring (page metadata, Vite entry, Vercel rewrite, sitemap) — run with `npm test`
  lib/
    format.ts      # pure episode-formatting helpers (no DOM/React)
    format.test.ts # node:test behavior tests — run with `npm test`
  assets/
    neon-logo.png            # network logo
    neon-site-background.png # hero background art
    observatory-views.jpg    # plate section backdrops
```

Pages are separate documents, not one SPA: `index.html` plus `about/`,
`dashboard/`, `archive/`, and `shows/<slug>/` each have their own
`index.html` and share `src/App.tsx`. The entry points are listed in
`vite.config.ts` — add a page there when adding a page here.

`src/App.tsx` holds the current show information, routes, and RSS links. Keep
public branding as `N E O N`, spelled one letter at a time.

## Adding a show

A new show touches seven steps across eight files — miss one and something silently
breaks. `npm test` pins steps 2, 3, 4, 5, 6 and 7 (`src/data/show-pages.test.ts`
for the page metadata, Vite entry, Vercel rewrite, and sitemap;
`src/data/theme-script.test.ts` for the inline theme script;
`src/data/show-table.test.ts` for the dashboard row matching the show
table; `src/data/feed-preload.test.ts` for the feed preloads): a copied page that still names the old show, a page with no Vite entry, Vercel
rewrite, or sitemap entry, a theme script that drifted from the other
pages, or a fetched feed with no preload, fails the suite instead of breaking silently. 4 Season Parenting is the live example: it now has all seven steps done — show page, Vite entry, and Vercel rewrite in PR #59, stats row in PR #67 — so copy it when adding the next show.

1. `src/App.tsx` — add an entry to `SHOWS` (slug, name, schedule,
   hosts, description, `details`, art, feed, page, and the Apple /
   Spotify / YouTube / TuneIn links). The home page lists it and
   `/shows/<slug>/` routes to it automatically.
2. `shows/<slug>/index.html` — copy an existing show page and update
   its title, description, canonical, Open Graph, and JSON-LD (both
   blocks). Update the preload hrefs too — the feed preload and the
   cover-art preload still point at the old show. Keep the inline theme script in `<head>` — every page
   carries its own copy so dark visitors never see a light flash.
3. `vite.config.ts` — add the page to the `input` map, or the build
   never emits it.
4. `vercel.json` — add a rewrite for `/<slug>/:path*` when the feed
   is served from `neon.pawating.com`; without it the feed URL on
   the site domain 404s.
5. `src/data/stats.ts` — add a `SHOW_STATS` row, or the show never
   appears on `/dashboard`. Use `null` for figures that have not
   been reported yet; never invent them. `src/data/show-table.test.ts`
   fails if the row is missing or disagrees with the show table on
   name, feed, or any of the links.
6. `public/sitemap.xml` — add the show page URL, or search engines
   never learn about it.
7. `index.html` and `dashboard/index.html` — add a
   `<link rel="preload" as="fetch" crossorigin>` line for the new feed
   to both lists, or the homepage and the dashboard wait on the JS
   bundle to fetch it. `src/data/feed-preload.test.ts` fails if a
   fetched feed is not preloaded on both pages.

Unknown paths render the home page (the `App()` fallback in
`App.tsx`), so a mistyped slug fails silently — check the URL after
adding a show.

## Scripts

```bash
npm install
npm run dev      # start the development server
npm run build    # type-check + production build to dist/
npm test         # node:test — runs every src/**/*.test.ts; a new test file runs with no script edit
npm run lint     # oxlint
npm run preview  # serve the production build locally
npm run check    # lint + tests + build, in one go — run before opening a PR
```

## Debugging

The site's only telemetry is on-device (Compass, `src/telemetry.ts`):
every event is a `[neon] {...}` line in the browser console, and the
last 50 sit in `sessionStorage` under `neon:telemetry` — paste
`JSON.parse(sessionStorage.getItem('neon:telemetry'))` into a bug
report. Nothing leaves the browser; only the page path is recorded,
never the query string. The events themselves are the `recordEvent(...)`
calls in `src/App.tsx` (a failed feed load is one — the page renders a
fallback link, so without the event a broken feed is silent).

## Deploy

Vercel project `neon-network` configuration:

- Root directory: `site`
- Build command: `npm run build`
- Output directory: `dist`
- Production domain: `www.needlesslyengineeredonlinenetwork.com`

`dist/` is generated static output and is not committed.
