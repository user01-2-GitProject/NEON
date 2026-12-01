# NEON — Needlessly Engineered Online Network

Landing page & episode archive for the NEON podcast network.
#ReadMe 

## Status

The site includes the network home, an About page, and canonical pages for
5:01 Diamond Hands, District Daily Dose, and Rarely Make History. DNS,
deployment, feed changes, and publication remain Jimmy-gated.

Imported on November 5, 2026 from `/tmp/neon-website`, whose source commit was
`339b9e9` on branch `neon/website`. The temporary source was left intact. Its
nested Git metadata, `node_modules/`, `dist/`, and local logs were not imported.

## Stack

- React 19 + TypeScript
- Vite (build/dev server)
- CSS custom properties (no framework)

## Palette (from the network logo)

| Token | Hex | Use |
|-------|-----|-----|
| `--bg` | `#f7f3ea` | Cream page background |
| `--surface` | `#ffffff` | Card/surface white |
| `--text` | `#33475e` | Body text |
| `--slate` | `#3d5a7e` | Primary (dish line work) |
| `--slate-deep` | `#2a3d57` | Dark accents |
| `--gold` | `#c9a227` | Golden-tan sunburst accents |
| `--gold-bg` | `rgba(201, 162, 39, 0.10)` | Subtle gold fills |

## Project structure

```
src/
  App.tsx        # page data, routes, and components
  index.css      # design tokens + component styles
  assets/
    neon-logo.png  # network logo
```

Vite builds the home page plus `/about/` and `/live/`. SEO pages under
`/shows/` are generated from the public RSS feeds before development and builds;
the same step regenerates `sitemap.xml` and `robots.txt`. RSS descriptions are
published as episode notes; full transcripts are not in the feeds and are not
yet part of the site build.

## Scripts

```bash
npm install
npm run dev      # start the development server
npm run build    # type-check + production build to dist/
npm run lint     # oxlint
npm run preview  # serve the production build locally
```

## Deploy

`dist/` is static output suitable for any static host.
