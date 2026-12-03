# MD Maker

Create new documents for the Library of Alexandria (Jimmy's library on the Rig — the Library of Alexandria; it is not the vault: the vault is the NeedlesslyEngineeredOnlineNetwork folder) that are **born organized**: every Markdown file the maker produces carries YAML frontmatter — title, date, type, category, tags — so the library harvester (`organize_library.py`, outputs in the Library's `_harvest/`) can catalog, date, tag, and link it the next time it runs. Use this whenever a new vault document is created: meeting notes, research briefings, status reports, or freeform notes.

Born from Jimmy's DeepSeek-built "md maker" script (vault root: `md maker.md`). That draft crashed — it referenced `format` and `sources` defaults its document definitions never defined. This version keeps its design (document types, prompts, MD/JSON/HTML outputs), fixes the bugs, is stdlib-only Python, and adds full CLI flags so agents can drive it without a terminal.

## The tool

`md_maker.py` sits beside this file. On the Rig it also lives at `~/md_maker.py`, and this skill is installed for Hermes at `~/.hermes/skills/note-taking/md-maker/`.

Document types and their section scaffolds:

- **Research Briefing** — Executive Summary, Key Findings, Sources
- **Meeting Notes** — Attendees, Discussion, Decisions
- **Project Status Report** — Status, Milestones, Next Steps
- **Freeform** — Notes

Output formats: `markdown` (with frontmatter), `json` (structured object), `html` (styled page).

## How to run it

Interactive (a human at a terminal — asks the type, title, one prompt per section, sources, tags, category, format, folder):

```
python3 md_maker.py
```

Non-interactive (agents — anything given as a flag skips its prompt; `--title` is the switch that selects this mode):

```
python3 md_maker.py --type "Meeting Notes" --title "NEON sync 2026-11-06" \
  --section "Attendees=Jimmy, iggy" \
  --section "Decisions=Ship the canon draft Friday" \
  --source "vault: NEON/SOURCE-OF-TRUTH.md" \
  --tags neon,meeting --category NEON \
  --out "~/Library of Alexandria/meetings"
```

- `--content "..."` lands in the first section; `--section "Name=text"` fills any named section (repeatable).
- `--date YYYY-MM-DD` overrides today. `--name` overrides the slugified-title filename.
- Default output folder is the current directory. **Always pass `--out` pointing at the right vault wing** when filing into the Library — a document in the wrong wing gets the wrong category in the harvest.
- Category should mirror the folder (e.g. filing in `NEON/Station` → `--category NEON/Station`) when it isn't obvious from `--out`.

## Rules

- New vault documents go through the maker, not hand-written files, unless the document is a special case (a SOUL, a spec with its own format law). The point is the frontmatter discipline: the harvest found 333 of 370 vault files untagged before this standard existed.
- Never edit the original `md maker.md` in the vault — it is Jimmy's source artifact; this skill is its working descendant.
- The maker writes one new file per run and never edits existing documents. If the target filename already exists, choose a distinct `--name` rather than overwriting silently.
- After filing several documents, re-run the harvester on the Rig (`python3 ~/organize_library.py`) so `catalog.json` and `index.html` pick them up.
