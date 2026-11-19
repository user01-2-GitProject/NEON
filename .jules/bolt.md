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

## 2026-11-18 - A data URI in source is bundle weight, not free
**Learning:** The Al Ellum medallion is a 35 KB base64 data URI that lived in `App.tsx` because the repo pipeline cannot carry binary assets — so it rode the initial JS bundle on every page (292 KB, ~12% of it) for a 26 px footer icon below the fold. `loading="lazy"` cannot help a data URI: there is no fetch to defer, the cost is the string sitting in the bundle. Fix: move the string to its own module and `import()` it when the footer comes within 400 px of the viewport (same IntersectionObserver gating as the plates) — the initial bundle drops ~35 KB raw / ~34 KB gzip and the chunk loads off the critical path.
**Action:** Any data URI (or other large inline blob) in source must be code-split behind a dynamic import if it renders below the fold — never left as a top-level const in the app bundle. Check `dist/` for the split: the base64 must appear only in the lazy chunk, never in the main bundle.
