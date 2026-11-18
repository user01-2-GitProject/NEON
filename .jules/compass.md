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

## 2026-11-17 - The funnel was wired on one row and blind everywhere else

**Learning:** `outbound_click` covered only the subscribe row, social
icons, and footer — so the dashboard (the page that lists every show's
Apple / Spotify / YouTube / RSS link), the three Apple channel links,
the failed-feed Apple fallback, and both mailto exits sent visitors out
with no signal. The funnel metric undercounted precisely where intent
was highest, and the fallback click — the one that says a broken feed
still converted — was invisible. A funnel event is only trustworthy if
every exit on every page fires it.
**Action:** When adding an exit event, grep every `<a href` in the app
for external, mailto, and sms targets and wire them all in the same
pass; re-grep after any page is added or reworked.
