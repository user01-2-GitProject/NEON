# NEON (`needlesslyengineeredonlinenetwork.com`) — SEO & Indexing Playbook

**Target Domain:** [https://needlesslyengineeredonlinenetwork.com](https://needlesslyengineeredonlinenetwork.com)  
**Brand / Entity:** N E O N — Needlessly Engineered Online Network  
**Stack:** Next.js 15 (App Router, `app/`, `middleware.ts`, `next.config.mjs`) on Vercel + Neon Postgres  
**Baseline Status (Nov 23, 2026):** `site:needlesslyengineeredonlinenetwork.com` returns **0 indexed pages** in Google Search. Third-party podcast directories such as [Rephonic — 5:01 Diamond Hands](https://rephonic.com/podcasts/501-diamond-hands) and [Rephonic — District Daily Dose](https://rephonic.com/podcasts/district-daily-dose) are already indexed, and a Google Business Profile for NEON was recently completed.

---

## 1. Quick-Start Prompt for Your Coding Agent

When you're ready to hand this off to a coding agent inside the `neon-podcasts` repo, point it at this file with:

> Read `neon-seo-playbook.md` and implement all **Part 2 (Coding Agent Tasks)** in this Next.js 15 App Router repo. Inspect `middleware.ts`, `next.config.mjs`, `app/`, and the Neon Postgres schema first so all routes, slugs, and platform links match the actual codebase. Run the verification checks in **Part 3** before finishing.

---

## 2. Part 1 — Owner / Off-Repo Tasks (Non-Code)

These steps cannot be done inside the codebase and directly trigger Google's initial crawl and entity linking:

- [ ] **Verify Domain in Google Search Console:** Add `needlesslyengineeredonlinenetwork.com` as a **Domain property** in [Google Search Console](https://search.google.com/search-console) using the DNS TXT record at your registrar (covers `https://`, `http://`, `www`, and apex together).
- [ ] **Submit Sitemap:** Once `app/sitemap.ts` is deployed, submit `https://needlesslyengineeredonlinenetwork.com/sitemap.xml` in Search Console under **Sitemaps**.
- [ ] **Request Indexing for Core Pages:** Use Search Console's **URL Inspection** tool to click **Request Indexing** on:
  - `https://needlesslyengineeredonlinenetwork.com/`
  - `/about`
  - Each of the 5 active show pages (*District Daily Dose*, *5:01 Diamond Hands*, *Unsuspected Killers*, *Rarely Make History*, *The Going Rate*)
- [ ] **Sync Google Business Profile:** Confirm the Google Business Profile website field is set to `https://needlesslyengineeredonlinenetwork.com` (matching the canonical URL) and uses consistent naming (`NEON` / `Needlessly Engineered Online Network`).
- [ ] **Add Backlinks from Distribution Channels:** Ensure your RSS feed `<link>` tags and show descriptions on Apple Podcasts, Spotify, YouTube, TuneIn, and podcast directories (Rephonic, Podnews, Listen Notes) point back to `https://needlesslyengineeredonlinenetwork.com` or the specific show URLs.

---

## 3. Part 2 — Coding Agent Tasks (Next.js 15 App Router)

### Task 1: Audit `middleware.ts` & Vercel Domain Headers
1. Inspect `middleware.ts` and ensure the `matcher` excludes crawler and metadata endpoints so Googlebot is never redirected, auth-gated, or blocked:
   - `/robots.txt`
   - `/sitemap.xml`
   - `/opengraph-image*` / `/twitter-image*`
   - `/_next/static`, `/_next/image`, `/favicon.ico`
2. Check `next.config.mjs` and Vercel domain settings:
   - Ensure one canonical host (either apex `https://needlesslyengineeredonlinenetwork.com` or `www`, recommending apex) returns `200` and the other returns a clean `308`/`301` redirect.
   - Verify production responses do **not** emit `X-Robots-Tag: noindex` (Vercel sets `noindex` on `.vercel.app` preview URLs by default—confirm the custom domain is treated as production).

### Task 2: Add `app/robots.ts`
Create `app/robots.ts` using Next.js 15's Metadata API so `/robots.txt` is always served cleanly:

```ts
import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/admin/'], // adjust to match actual private routes
      },
    ],
    sitemap: 'https://needlesslyengineeredonlinenetwork.com/sitemap.xml',
  };
}
```

### Task 3: Add Dynamic `app/sitemap.ts`
Create `app/sitemap.ts` querying Neon Postgres for all published shows and episodes (plus static routes):

- Static routes: `/`, `/about`, `/shows`, `/forgotten-shows` (verify actual route names in `app/`).
- Dynamic routes: all active `/shows/[slug]` pages (`priority: 0.8`, `changeFrequency: 'daily'` or `'weekly'`) and all published episode pages (`priority: 0.7`, `lastModified` from episode publish timestamp).
- Use `export const revalidate = 3600;` (or dynamic rendering) so new episodes appear in `/sitemap.xml` automatically without a full redeploy.

### Task 4: Per-Route `generateMetadata()` & Canonicals
Set `metadataBase: new URL('https://needlesslyengineeredonlinenetwork.com')` in `app/layout.tsx`, then implement unique `generateMetadata()` on every public route:

| Route | Title Pattern | Description Focus | Canonical |
| :--- | :--- | :--- | :--- |
| `/` | `N E O N — Needlessly Engineered Online Network` | Robot-made radio, stated openly — AI-hosted daily & weekly shows | `/` |
| `/about` | `About \| N E O N` | Network mission, transparent AI-hosted format, call sign | `/about` |
| `/shows/[slug]` | `[Show Name] — [Topic/Angle] \| N E O N` | Host(s), cadence, and show premise | `/shows/[slug]` |
| `/shows/[slug]/[episode]` | `[Episode Title] — [Show Name] \| N E O N` | Episode summary / hook from show notes | `/shows/[slug]/[episode]` |

- Include `alternates: { canonical: '...' }` on every route so query parameters (`?utm_source=...`, etc.) never create duplicate URLs.
- Include Open Graph (`openGraph`) and Twitter (`twitter`) metadata referencing each show's cover art.

### Task 5: Embed JSON-LD Structured Data
Add a reusable `<JsonLd data={...} />` helper component rendering `<script type="application/ld+json">` in Server Components:

1. **Homepage (`/`):** `Organization` schema with:
   - `name`: `"Needlessly Engineered Online Network (NEON)"`
   - `url`: `"https://needlesslyengineeredonlinenetwork.com"`
   - `sameAs`: array of official Apple Podcasts, Spotify, YouTube, TuneIn, and Google Business Profile URLs.
2. **Show pages (`/shows/[slug]`):** `PodcastSeries` schema with `name`, `description`, `url`, `webFeed` (RSS URL), `image`, and `author`/`publisher` referencing NEON.
3. **Episode pages (`/shows/[slug]/[episode]`):** `PodcastEpisode` schema with `name`, `description`, `datePublished`, `url`, `partOfSeries`, and `associatedMedia` (`AudioObject` with `contentUrl` pointing to the MP3/audio URL).

### Task 6: Render Server-Side Show Notes & Transcripts
Because NEON already generates scripts in the pipeline, each episode page should render **server-side HTML** (not client-only fetched text behind a tab/modal that isn't in the initial SSR payload) containing:
- Concise episode summary / bullet takeaways
- Full episode script / transcript (collapsible via native `<details>`/`<summary>` or clean section so it stays readable for humans and fully crawlable for Googlebot)
- Internal links back to the parent show page, adjacent episodes, and RSS feed

### Task 7: Positioning & Keyword Angle
Keep the **"robot-made radio, stated openly"** / transparent AI podcast network angle prominent in homepage and `/about` headings (`<h1>`, `<h2>`) and meta descriptions. Ranking for AI-hosted / transparent AI podcast queries is far faster and less competitive early on than generic broad terms like "sports podcast" or "true crime podcast."

---

## 4. Part 3 — Verification Checklist (Run Before Finishing)

Have the coding agent verify all of the following against the local build (`npm run build && npm run start`) and/or production deploy:

- [ ] `curl -I https://needlesslyengineeredonlinenetwork.com/robots.txt` returns `200 OK` and includes `Sitemap: https://needlesslyengineeredonlinenetwork.com/sitemap.xml`.
- [ ] `curl -s https://needlesslyengineeredonlinenetwork.com/sitemap.xml` returns valid XML containing `/`, `/about`, and dynamic show/episode URLs.
- [ ] `curl -I https://needlesslyengineeredonlinenetwork.com/` returns `200 OK` with **no** `X-Robots-Tag: noindex` header.
- [ ] View-source on a show page and an episode page confirms unique `<title>`, `<meta name="description">`, `<link rel="canonical" ...>`, `<script type="application/ld+json">`, and server-rendered episode text/transcript in the raw HTML response.
- [ ] Validate structured data with Google's [Rich Results Test](https://search.google.com/test/rich-results) after deploying.
