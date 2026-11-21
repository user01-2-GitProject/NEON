# Pathfinder's Journal — Critical Learnings Only

This journal is NOT a log. Entries go here only for critical developer
experience learnings: recurring confusion patterns, workflow issues that
repeatedly slow developers down, rejected DX improvements with important
context, surprising onboarding challenges, or reusable maintainability
patterns for this project. Routine work is not journaled.

Format:

## YYYY-MM-DD - [Title]

**Learning:** [Developer experience insight]

**Action:** [How to apply next time]

---

## 2026-11-16 - Docs that duplicate token values drift from the logo canon

**Learning:** `site/README.md` listed `--bg #f7f3ea` and `--gold #c9a227`
long after PR #29 aligned the live site to the logo canon (`#f9f2e2`,
`#a8895e`). A developer copying the README's hex values would have shipped
off-brand colors. This is the same drift pattern as the onboarding pack's
§3 canon: any doc that restates a brand value instead of pointing at its
source goes stale the next time the source changes.

**Action:** Never duplicate hex values in docs. Point at `src/index.css`
as the single source of truth for design tokens, and treat a README
palette table as a mirror to re-check whenever `index.css` changes.

---

## 2026-11-18 - A hand-listed test command diverges across branches and drops tests at merge time

**Learning:** `npm test` listed each test file by hand. When
`stats.test.ts` landed on main (2026-11-18), seven open branches still
carried older lists, and PR #79's branch had edited the same line to add
`video.test.ts` while dropping `stats.test.ts` — whichever side wins
that merge drops the other's tests while `npm test` still exits green.
A file list every test-adding branch must edit is a merge-conflict
point, not a config.

**Action:** Prefer test-runner discovery (`node --test "src/**/*.test.ts"`)
over hand-maintained file lists. A new `*.test.ts` under `src/` runs with
no script edit, and the line stops being something branches fight over.
If `npm test` ever skips a file, the glob is wrong — never add a file to
the script by hand again.

---

## 2026-11-18 - A checklist in prose is not a check

**Learning:** The README's six-place "Adding a show" checklist (PR #77)
existed before 4 Season Parenting was added — and 4SP still arrived
partial: a dashboard row, no show page, no Vite entry, no Vercel
rewrite, a 404ing feed URL. It took a follow-up PR (#59) to finish
what the checklist had listed. Prose tells the next developer what to
do; it cannot prove they did it, and the failure mode is silence — the
page builds, the site deploys, the show just isn't there.

**Action:** Pin multi-file checklists with a test, not just a README
section. `src/data/show-pages.test.ts` now fails `npm test` when a
show page's wiring is incomplete. When a new checklist lands in the
README, ask in the same PR: what test would fail if a step were
skipped? If the answer is "none", the checklist is a wish.
