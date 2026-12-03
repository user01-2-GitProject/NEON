---
title: Skills Directory
date: 2026-11-22
type: note
category: Bots/Skills-Directory
tags: neon, bots, skills
---
# Skills Directory

Every skill the org has, in one place. The catalog lists what each
skill does and where it lives — nothing here is tied to a person,
only to a location.

## How to use it

1. Before a task, scan [[Catalog]] for a skill that fits.
2. Open only that one skill, from the location listed.
3. Follow it for that task, then let it go. Never load a whole store.

## The locations

- **This vault** — `Bots/Skills-Directory/custom-skills/<skill>/SKILL.md`
  Full text, readable by any agent on any box. The org's own playbooks.
- **Hermes tree** — `~/.hermes/skills/<category>/<skill>/SKILL.md`
  Present on all three boxes (VPS, Rig, Bat) in each Hermes install.
- **Muse system store** — `/opt/muse/skills/<skill>/SKILL.md`
  The Muse platform's built-in skills, on the Muse host.

## House rules

- **Skills first.** No task starts until the catalog has been checked
  for a fitting skill.
- **Ponytail is the coding standard.** Every coder works Ponytail-style:
  the smallest change that fully solves the task, reuse before writing,
  stdlib before custom, no code nobody asked for. Its full text is in
  the vault store.
- New reusable playbook? It goes in the vault store with a catalog
  line. A skill nobody can find doesn't exist.
