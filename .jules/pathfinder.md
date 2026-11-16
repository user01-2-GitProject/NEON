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
