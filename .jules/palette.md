# Palette's Journal — Critical Learnings Only

This is NOT a log. Only add entries for critical UX/accessibility
learnings: an a11y issue pattern specific to this app's components, a
UX enhancement that was surprisingly well/poorly received, a rejected
UX change with important design constraints, a surprising user behavior
pattern, or a reusable UX pattern for this design system.

Do NOT journal routine work ("added ARIA label to button"), generic
accessibility guidelines, or UX improvements without learnings.

Format:
## YYYY-MM-DD - [Title]
**Learning:** [UX/a11y insight]
**Action:** [How to apply next time]

## 2026-11-16 - Per-control a11y was good; page-level keyboard navigation was missing
**Learning:** Every control on the site already carried aria-labels, titles, and focus styles, yet no page had a skip-to-content link — keyboard users had to tab through the brand, three nav links, and the theme toggle on every page before reaching content. Per-control a11y work had never been checked against the page-level keyboard path, and the five page types each render their own `<main>` in a switch, so the gap repeated five times from one missing pattern.
**Action:** When auditing this app, check the page-level keyboard path first (skip link, landmarks, heading order) before polishing individual controls — and when adding a landmark-level fix, grep for every `<main>` in the page switch, not just the home page.

## 2026-11-17 - Native media elements were the unlabeled controls
**Learning:** Every button and link on the site already had aria-labels, yet the native `<audio>` players on show and archive pages had no accessible name — a screen reader announced up to ten identical "audio" elements with no way to tell which episode each one plays. Native browser controls do not inherit the surrounding heading as their name, so they need an explicit `aria-label` just like any custom button.
**Action:** When auditing this app, check native media elements (`<audio>`, `<video>`, `<iframe>`) for accessible names alongside custom controls — and name each player with the episode it plays.

