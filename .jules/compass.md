# Compass 📊 — Journal

Critical observability learnings only. Routine instrumentation is not
journaled.

## 2026-11-16 - The site's whole conversion funnel was unmeasured

**Learning:** Every listen action on the site leaves the site — Apple
Podcasts, Spotify, YouTube, TuneIn, RSS, the socials — and nothing
recorded which destination a visitor chose, from which show. The team
could see episode counts and feed health, but not whether the site was
actually sending listeners anywhere. The fix is one `outbound_click`
event (destination + show slug + page, no PII) on the subscribe row,
social icons, and footer links, using a vendor-free console +
sessionStorage sink that stays on the visitor's own device.
**Action:** When a site's purpose is sending people elsewhere, instrument
the exits before anything else — a page that converts to nothing
measurable is flying blind even when its own systems look healthy.
