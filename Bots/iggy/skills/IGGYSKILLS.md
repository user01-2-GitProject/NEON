---
title: IGGYSKILLS
date: 2026-11-22
type: note
category: Bots/iggy/skills
tags: neon, bots, iggy
---
# IGGYSKILLS

iggy's own skill stores. The org-wide catalog lives in
Bots/Skills-Directory — this page is just where iggy's copies sit.

## Stores

- **Muse system store** — `/opt/muse/skills/<skill>/SKILL.md`
  58 platform skills on iggy's host (bookings, shopping, documents,
  media, scheduling, and the rest). iggy reads these natively; any
  other agent that needs one's full text asks iggy.
- **Custom store** — `~/workspace/custom-skills/<skill>/SKILL.md`
  24 of the org's own playbooks on iggy's host, Ponytail included.
  These are the living originals; snapshots sit in the
  Skills-Directory vault store for every agent to read.

## How iggy works

- Skills first: check the shared Catalog before a task, load the one
  skill that fits, let it go when the job's done.
- Coding runs Ponytail-style: smallest change that fully solves it.
- A new playbook iggy writes lands in the custom store and gets a
  line in the shared Catalog the same day.
