# Bolt ⚡ — journal

Critical learnings only: performance bottlenecks specific to this
codebase, optimizations that surprisingly didn't work, rejected changes
with a valuable lesson, codebase-specific patterns or anti-patterns,
surprising edge cases. Not a log of routine work.

## 2026-12-12 - viewForSession hides a DB round-trip behind an innocent name
**Learning:** `viewForSession`/`viewingAsOwner` (`Website/lib/view-as-server.ts`) look like cheap session checks, but for an owner session they query `owner_approved` from the users table — a full `sql` round-trip. Pages that `await`ed the view check before their parallel read block (`/live`, `/settings`) silently re-serialized that round-trip ahead of reads it does not feed. The Dec 7 audit counted `await sql` in page bodies; this one is an `await` of a helper, so grep for `sql` never sees it.
**Action:** When auditing a page's serialized reads, treat `viewForSession`/`viewingAsOwner` as a DB read and fold it into the page's `Promise.all`/`allSettled` batch. Same suspicion applies to any helper wrapping `sql` (profile, limits, settings getters) awaited ahead of independent reads.

## 2026-12-07 - A page without generateMetadata can hide the same waterfall in its body
**Learning:** The 2026-12-05 entry claimed all four `generateMetadata` pages were audited — but `/live` has static metadata and still paid for three serialized D1 round-trips in its page body (`listSessions`, `getHomeRails`, channel-id lookup), each in its own try/catch. The metadata audit never looked at it. Same `Promise.allSettled` fix as the show page (allSettled, not all, so each read keeps its own fallback), 3 serialized walls → 1.
**Action:** When auditing for sequential `await sql` calls, check every server-component page body, not just `generateMetadata` pages — a page with static metadata can hide the same waterfall. The home page has the same shape (rails, then `activeViewers`) and is next if a run wants another round-trip off the landing page.

## 2026-12-01 - Feed item extraction is not the bottleneck; the DOMParser parse is
**Learning:** `fetchEpisodes` calls `getElementsByTagName` six times per
feed item, which looks wasteful — but benchmarked against the real
feeds (110 items across all six, jsdom): extraction costs 0.78 ms
total while the `DOMParser` parse of the same XML costs 25 ms. A
single-pass `children` loop was 7% SLOWER, not faster. Per-item
extraction is ~3% of feed cost, so it is not worth touching.
**Action:** Don't chase per-item extraction on the feed path. If feed
parsing ever needs to be faster, the lever is parsing less XML (or off
the main thread), not fewer DOM lookups per item.

## 2026-12-05 - Listen page was the last double-read; the Dec 2 "last waterfall" claim missed it
**Learning:** The 2026-12-02 entry said the show page "was the last sequential waterfall" — but `Website/app/listen/[token]/page.tsx` read its show row twice per load too (`generateMetadata` + page, same `select * from shows where rss_token = ...`), because that audit checked pages with obvious waterfalls, not metadata/page double-reads on other routes. Same React `cache()` fix as the show page: 3 round-trips → 2 per listen-page load. All four `generateMetadata` pages are now audited: show page and episode page already use `cache()`, listen page now does, and `app/[show]/page.tsx` reads nothing in metadata.
**Action:** When auditing for double-reads, check every page with `generateMetadata` — not just the ones with obvious waterfalls. The four pages are `app/shows/[id]`, `app/episodes/[id]`, `app/listen/[token]`, `app/[show]`.

## 2026-12-02 - Neon `sql` is one HTTPS round-trip per query, and it is NOT deduped like fetch
**Learning:** `sql` in `Website/lib/db.ts` is Neon's serverless HTTP driver, so every `await sql` is a separate HTTPS round-trip — and unlike `fetch`, identical `sql` calls are NOT deduped across `generateMetadata` and the page component in the same request. The show page paid for it twice over: `generateMetadata` and the page each read the same show row, and the page then awaited six more reads one by one — 7 serialized round-trips per load. Fix: share the show row through React `cache()` (one round-trip per request) and fire the five id-only reads in one `Promise.all` (one more round-trip). Simulated at 60 ms per round-trip: 424 ms → 121 ms of serialized DB wait, 7 → 2 round-trips. The home page and browse API already parallelize; the show page was the last sequential waterfall.
**Action:** When auditing a Website server component or route handler, count serialized `await sql` calls — each is a full round-trip, and `Promise.all` is the fix for independent reads. Never assume a row read in `generateMetadata` is free in the page: wrap shared reads in React `cache()`. Check the same pattern on any new page before it ships.

## 2026-11-22 - Defer feed description parsing until render
**Learning:** `fetchEpisodes` in `site/src/App.tsx` called `stripHtml` (a
full `DOMParser` document parse) for every `<item>` in a feed, but only
the newest 10 ever render (show pages) and the home page's "Latest:"
line renders none of the descriptions. The cost grows with feed size:
District Daily Dose is daily, so the wasted parses grow by one a day.
Fix: store raw description HTML in the feed cache, parse with
`stripHtml` only when rendering the 10 displayed episodes. The cache
key stays the same (per feed URL), so no cache invalidation complexity.
**Action:** When a list is fetched and only a prefix renders, defer any
per-item expensive work until after the sort + slice. Check every new
feed-driven render path for the same pattern.

## 2026-11-16 - Feed parsing pays per episode, not per rendered episode
**Learning:** `fetchEpisodes` in `site/src/App.tsx` ran `stripHtml` — a full
`DOMParser` document parse — for every `<item>` in a feed, but only the
newest 10 ever render (show pages) and the home page's "Latest:" line
renders none of the descriptions. The cost grows with feed size: District
Daily Dose is daily, so the wasted parses grow by one a day. Fix: sort on
the cheap fields first, slice, then strip only the survivors — and skip
descriptions entirely for the home-page line. The cache key must carry the
limit/descriptions options, or a 1-item fetch poisons a 10-item one.
**Action:** When a list is fetched and only a prefix renders, defer any
per-item expensive work until after the sort + slice. Check every new
feed-driven render path for the same pattern.

## 2026-11-16 - First paint waits on JS: preload first-paint images from HTML
**Learning:** Every page is an empty `<div id="root">` until the 290 KB JS bundle downloads and React mounts, so the first paint's images are discovered late: the 1.7 MB logo (navbar, hero, footer on every page) and the 1.7 MB hero background (CSS `url()`, home only) are only requested after React renders. Preloading them from the HTML `<head>` starts those downloads in parallel with the bundle. Vite rewrites a preload `href="/src/assets/..."` to the hashed output URL, which matches the URL the JS import and the CSS `url()` resolve to — so the browser reuses the preloaded response instead of downloading twice. Verified in `dist/` output, not assumed.
**Action:** Any asset needed for first paint must be preloaded from HTML, never left to JS discovery. Always check the built HTML/CSS/JS agree on one hashed URL; a preload Vite does not rewrite 404s silently.

## 2026-11-16 - Binary assets cannot ride the connector push flow
**Learning:** The GitHub connector's `push-files` snapshot accepts UTF-8 content only — a binary file rejects the whole snapshot. The real fix for the 1.7 MB logo and 1.7 MB hero background (recompression / resizing to the 40–220 px they render at) therefore cannot ship through this route at all; it needs a binary-capable path (Jimmy or another tool). Preloads are the text-only lever for image weight.
**Action:** Do not spend a Bolt run on image recompression until a binary-capable push path exists. If a future run finds the images resized, the preloads stay valid — they reference the source path, not the bytes.

## 2026-11-17 - CSS backgrounds have no lazy loading — gate below-fold ones
**Learning:** Unlike `<img loading="lazy">`, a CSS `background-image` has no lazy option: the browser fetches it the moment the element renders, even far below the fold. The home page's two decorative plates (`.plate--sky`, `.plate--works`) pulled the 225 KB observatory image during first paint, competing for bandwidth with the preloaded first-paint images — despite the plates sitting two screens down. Fix: gate the `background-image` rules behind a `.plate--loaded` class that an `IntersectionObserver` adds when a plate comes within 400px of the viewport (with an immediate-load fallback when the observer is unavailable). Verified in the built bundle + CSS, not assumed: the image URL appears only under `.plate--loaded` selectors, and the plates render unloaded until intersection.
**Action:** Any future below-fold CSS background must be gated the same way — never a bare `background-image` on a below-fold element. First-paint images stay preloaded from HTML; below-fold images stay unloaded until approached.

## 2026-11-20 - A feed preload must carry crossorigin, and the href is the App.tsx URL
**Learning:** Preloading an RSS feed with `<link rel="preload" as="fetch">` only reuses the download if the preload matches the `fetch()` call: `fetch()` defaults to CORS mode with same-origin credentials, which is exactly what the bare `crossorigin` attribute requests — without it the browser downloads the feed twice. And like the cover-art trap, the feed has two URLs: App.tsx fetches the site-domain URL (same-origin, via the Vercel rewrite), while the page's JSON-LD webFeed points at the pawating host — preloading the JSON-LD URL would download twice too.
**Action:** Any future fetch preload takes its href from the code that calls fetch(), never from meta/JSON-LD, and always carries crossorigin.

## 2026-11-22 - Vercel serves hashed Vite assets with max-age=0 — set immutable yourself
**Learning:** Every file Vite emits under `dist/assets/` carries a content hash in its name, but Vercel's default `Cache-Control` for them is `public, max-age=0, must-revalidate` — verified live 2026-11-22 on the JS bundle (259 KB), the CSS, the 1.7 MB logo, the 1.7 MB hero background, and the medallion chunk. The site is multi-page with full page loads, so every navigation revalidated all of those before rendering, even though the bytes never change for a given hash. Fix: one `headers` entry in `site/vercel.json`, source `/assets/(.*)`, `Cache-Control: public, max-age=31536000, immutable`. Safe only because the scope is `/assets/`: everything Vite emits there is content-hashed, so a changed file gets a new URL and the HTML (still `max-age=0`) always points at the current one.
**Action:** Any future hashed-asset directory gets the same treatment; never extend the immutable scope to unhashed paths — `public/` files (favicon, og-image, sitemap) are served by fixed name and must keep revalidating. Re-check the live header after deploy: a new build hash must still return 200 with the immutable header, and the HTML must reference the new hash.

## 2026-11-23 - toLocaleDateString builds a fresh Intl formatter per call
**Learning:** `formatDate` in `site/src/lib/format.ts` called `toLocaleDateString` with options, which constructs a fresh `Intl.DateTimeFormat` on every call — and `fetchEpisodes` calls it once per feed item, ~150 times for the home page's five feeds. Measured in Node: 150 calls cost 59.40 ms fresh vs 0.34 ms through one shared `Intl.DateTimeFormat` (identical output). The per-item cost hid inside the feed path, not the render path, so the earlier stripHtml deferral never touched it.
**Action:** Never construct an `Intl` formatter (or any locale object) inside a per-item helper — hoist one module-level instance. When auditing a feed-driven path, check every per-item call for hidden construction cost, not just DOM work.

## 2026-11-19 - A show cover has two URLs: preload the rendered one, not the og:image
**Learning:** Every show page preloaded the navbar logo but not its own cover art — the page's largest first-paint image (340px frame, 343 KB–1.6 MB files), which the browser only discovered after the JS bundle ran and React mounted. The trap: each cover has TWO URLs. The `<img>` renders the `art` URL from App.tsx SHOWS (site domain); the static page's og:image is a different URL for DH and UK (pawating host). A preload must match the rendered src exactly or the browser downloads the image twice — preloading the og:image URL would have been wrong for two of the five shows. All five App.tsx art URLs verified HTTP 200 before preloading.
**Action:** When preloading a rendered image, take the URL from the component that renders it (App.tsx SHOWS), never from the page's meta tags. If a show's art URL changes in App.tsx, the preload in its static page must move with it — the comment on each preload says so.

## 2026-11-26 - Homepage feed preload list can drift from SHOWS
**Learning:** The homepage comment said all six feed fetches were preloaded, but the hand-maintained list omitted Never Hurt a Fly even though its feed was live in `SHOWS`. Its latest line therefore waited for the JavaScript bundle and React mount before fetching.
**Action:** Compare every homepage feed preload href against every non-null `SHOWS.feed` whenever a show launches; comments claiming complete coverage are not proof.

## 2026-11-24 - Preload lists are hand-maintained per page: a new show ships without them
**Learning:** When 4 Season Parenting joined the lineup (PR #140), its show page shipped with zero preloads and the home page kept preloading only the old five feeds — the logo and feed preloads are hand-written lines in each static HTML page, nothing generates them from SHOWS. The 4SP card's "Latest:" line and its show page's episode list therefore waited on the JS bundle + a cold feed fetch, while every other show downloaded its feed in parallel with the bundle. The fix is the same lines in the same spots (logo + feed on the show page, feed on home), with the href copied verbatim from App.tsx SHOWS.
**Action:** Whenever a show is added (or a feed/art URL moves in SHOWS), check every page that lists feeds or first-paint images: site/index.html plus the show's own page under site/shows/. A new page with no preload lines is the tell.

## 2026-11-28 - A page that fetches feeds needs preloads, not just show pages
**Learning:** The dashboard fetches all six feeds (one live count per DashCard via `useLiveCount`) but preloaded none of them — the 2026-11-24 standing action audited only site/index.html and the show pages under site/shows/, so a non-show page that fetches feeds slipped through. Its live counts and latest lines waited on the JS bundle + React mount + six cold fetches, exactly the gap the home-page preloads closed. The fix is the same six lines, with hrefs copied verbatim from src/data/stats.ts `feedUrl` (which matches SHOWS).
**Action:** When auditing feed preloads, check every page that calls `useEpisodes` — the dashboard fetches feeds too — not just the home page and show pages.

## 2026-11-29 - vercel.json headers DO reach rewritten (proxied) feed responses
**Learning:** The six show feeds are served through Vercel rewrites to neon.pawating.com, and it was an open question whether a `headers` entry in `site/vercel.json` would apply to those proxied responses at all. Live proof it does: every feed response carries `Strict-Transport-Security`, which only exists in the catch-all `/(.*)` headers entry — Vercel applies configured headers after routing, rewrite included. So a `Cache-Control` entry for `/(.*)/feed.xml` reaches the feeds: `public, max-age=60, stale-while-revalidate=600` replaces the live `max-age=0, must-revalidate` (measured 0.57–0.84s per feed revalidation). Repeat navigations inside 60s make zero feed requests; after that the stale copy renders instantly while the browser revalidates in the background. Worst-case staleness is one 60s window after a publish — the episode lists refresh on the next navigation.
**Action:** Cache headers on proxied paths are a live lever, same as on static assets — the mechanism is proven by the HSTS header on feed responses, so only the new value needs a post-deploy check (confirm a feed returns the new Cache-Control and a repeat fetch is served from cache). Never extend the scope to unhashed paths; feed XML is safe only because 60s of staleness is immaterial to an episode list.
