# NEON — Needlessly Engineered Online Network

Standalone website for the NEON podcast network.

## Status

The site uses the approved network name, show facts, schedules, hosts, and RSS
links. It includes an About page and one search-friendly page for each show.
DNS, deployment, feed migration, and publication remain Jimmy-gated.

The React scaffold was imported on November 5, 2026 from `/tmp/neon-website`
(source commit `339b9e9`, branch `neon/website`) and replaced the earlier plain
HTML/CSS prototype on this branch. Git history preserves the prototype.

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

`src/App.tsx` holds the current show information, routes, and RSS links. Keep
public branding as `N E O N`, spelled one letter at a time.

## Scripts

```bash
npm install
npm run dev      # start the development server
npm run build    # type-check + production build to dist/
npm run lint     # oxlint
npm run preview  # serve the production build locally
```

## Deploy

Vercel project `neon-network` configuration:

- Root directory: `site`
- Build command: `npm run build`
- Output directory: `dist`
- Production domain: `www.needlesslyengineeredonlinenetwork.com`

`dist/` is generated static output and is not committed.
