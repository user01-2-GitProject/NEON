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

## 2026-11-18 - aria-label on a role-less div is silently ignored
**Learning:** Both social-icon rows carried an `aria-label` on a plain `<div>` — "N E O N on social media" and "Email and listening" — and neither label ever reached a screen reader, because a generic `<div>` has no accessible-name computation. The labels looked correct in the source and passed a grep for "aria-label coverage", while assistive tech announced two unlabeled groups of icon links. The same trap as the 2026-11-17 audio finding: the label is present, the element just cannot carry it.
**Action:** When auditing this app, grep for `aria-label` on `div`/`span` elements with no `role` and no implicit landmark — a label without a role is a dead attribute. The fix is one word (`role="group"`), not a rewrite, and it applies wherever a row of icon-only links is grouped under a label.

## 2026-11-18 - Async feed content had no live region at all
**Learning:** Every show page loads its episode list from the feed after the page renders, and the loading/failure text was plain `<p>` — the app had zero live regions, so a screen reader user heard "Latest episodes" and "Loading episodes…" and then nothing: neither the list's arrival nor the failure was ever announced. The fix is `role="status"` on the status text only, never on the loaded list — wrapping the list would read all ten episodes aloud on arrival.
**Action:** When auditing this app, check async content for live regions alongside static labels — a status message that only changes visually is silent to screen readers. Put `role="status"` on the status text (loading and failure), and keep the loaded content out of the live region.

## 2026-11-23 - A state exposed only to assistive tech is invisible to sighted users
**Learning:** The main nav already marked the current page with `aria-current="page"`, so screen readers announced "you are here" — but nothing in the CSS ever styled that attribute, so sighted visitors got no current-page cue at all. The mirror of the 2026-11-18 role-less-div finding: there the label was present but unreachable; here the state was exposed but unstyled. An ARIA state with no visual counterpart is half a feature.
**Action:** When auditing this app, check every ARIA state (`aria-current`, `aria-pressed`, `aria-expanded`) for a visual counterpart — if the state exists for assistive tech, sighted users need to see it too. The fix is a CSS selector on the attribute, not new markup.

## 2026-11-25 - A merged a11y fix can be silently reverted by a later merge
**Learning:** PR #144 (upload live region + rejected-file clearing) merged 2026-11-24 16:31 ET, yet main the next morning had none of it — merge 9520c990 (PR #146) dropped all four hunks even though #146's branch never touched the upload section, while the merge just before it (#145) preserved them. A PR's "merged" stamp proves a change entered main once, not that it is still there: a later branch merge on the same file can silently take the old text, and nothing in the merge flow flags it.
**Action:** When auditing this app, spot-check that previously merged Palette fixes are still present in main (grep for the marker, e.g. `rejectFile` / `role="status"` on the upload message) before hunting for new gaps — and after a restore merges, flag any open PR branched from pre-fix main for a rebase so it cannot re-revert the fix.

## 2026-12-02 - A fix in a dead codebase protects nothing; the pattern moved with the code
**Learning:** The 2026-11-17 audio-label fix lived in the old Vite site, which was archived on 2026-12-01 — and the new Next.js app reintroduced the same failure: EpisodesPanel renders a raw `<audio>` per episode with no accessible name, while the app's own AudioPlayer component already names its player (`Audio player: ${title}`). A correct pattern in one component does not propagate to its siblings, and a fix that only exists in archived code never reaches the live app.
**Action:** When the codebase moves, re-run the journal's checks against the new tree from scratch — never assume prior fixes carried over. When fixing, mirror the correct pattern already present in a sibling component rather than inventing new label copy.

## 2026-12-05 - Errors and notices need different live-region roles; the journal's own prescription was for status, not errors
**Learning:** Restoring the reverted #144 upload live region, the 2026-11-18 entry said to use `role="status"` — but that entry was about async feed load status, and the app's living convention splits the two cases: errors use `role="alert"` (BriefingsPanel, FollowButton, LiveChat, ViewAsSwitcher, LiveSessions, EpisodesPanel itself twice), while `role="status"` is reserved for non-error notices (LiveRoom, ShowHero, LiveChannelPlayer). An error after a failed button click needs the assertive announcement; a polite status can be missed mid-interaction. Copying the journal's letter would have made the five EpisodesPanel error spans the only errors in the app announced politely.
**Action:** When restoring or adding a live region, check what role the app's current components use for the same kind of message — errors get `role="alert"`, notices get `role="status"` — rather than reusing whichever role an older journal entry happened to name.
