# Bolt ⚡ — journal

Critical learnings only: performance bottlenecks specific to this
codebase, optimizations that surprisingly didn't work, rejected changes
with a valuable lesson, codebase-specific patterns or anti-patterns,
surprising edge cases. Not a log of routine work.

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

## 2026-11-19 - A show cover has two URLs: preload the rendered one, not the og:image
**Learning:** Every show page preloaded the navbar logo but not its own cover art — the page's largest first-paint image (340px frame, 343 KB–1.6 MB files), which the browser only discovered after the JS bundle ran and React mounted. The trap: each cover has TWO URLs. The `<img>` renders the `art` URL from App.tsx SHOWS (site domain); the static page's og:image is a different URL for DH and UK (pawating host). A preload must match the rendered src exactly or the browser downloads the image twice — preloading the og:image URL would have been wrong for two of the five shows. All five App.tsx art URLs verified HTTP 200 before preloading.
**Action:** When preloading a rendered image, take the URL from the component that renders it (App.tsx SHOWS), never from the page's meta tags. If a show's art URL changes in App.tsx, the preload in its static page must move with it — the comment on each preload says so.
