---
id: NEON-18
title: Can't edit a show that's already running
status: up-next
owner:
area: website
started_from: 04b2bc16
links: Linear NEON-18
---

## Problem

Jimmy can't edit shows that are already running. Not yet known whether this is
on the website or in the app, or on the owner account or someone else's show.

## Plan

- The server already allows the show's creator or the owner to save changes
  (`PUT /api/shows/[id]/spec`); saving never touches existing episodes.
- The website hides it: `Website/app/shows/[id]/edit/page.tsx` sends anyone
  but the owner (viewing as Admin) back to the show page, and the setup panel
  (`Website/app/shows/[id]/page.tsx`, ShowSpecPanel) is owner-only.
- Fix: let the show's creator in too (use `callerCanManageShow` from
  `Website/lib/show-access.ts`). Add a test: a member can edit their own show,
  not someone else's.
- The app already has show settings (`MobileApp/app/create/settings.tsx`).

## Log

- 2026-12-10, Gizmo (Claude): found the cause above by reading main. No code yet.

## Handoff

- **Where it is:** nothing started.
- **Done:** cause found.
- **Not done:** the fix.
- **Next step:** ask Jimmy website or app; if it's the owner account on the
  website, check the view switcher is on Admin first.
- **Waiting on Jimmy:** website or app, and whose show?
