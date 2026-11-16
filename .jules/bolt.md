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
