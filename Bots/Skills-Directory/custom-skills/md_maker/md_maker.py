#!/usr/bin/env python3
"""MD Maker — vault-standard document generator.

Creates documents that are born organized: every Markdown file carries
YAML frontmatter (title, date, tags, category, type) so the Library of
Alexandria harvester (organize_library.py) can catalog it immediately.

Born from Jimmy's DeepSeek-built "md maker" script (vault: md maker.md),
rebuilt working: the original referenced defaults that were never
defined (format, sources) and crashed; this version is stdlib-only and
supports both interactive prompts and full CLI flags for agents.

Examples:
  python3 md_maker.py                      # interactive
  python3 md_maker.py --type "Meeting Notes" --title "NEON sync" \
      --section "Decisions=Ship it Friday" --tags neon,meeting \
      --category NEON --out "~/Library of Alexandria/meetings"
  python3 md_maker.py --title "Quick note" --content "..." --format json
"""
import argparse
import html
import json
import os
import re
import sys
from datetime import date

DOCUMENTS = [
    {"name": "Research Briefing",
     "sections": ["Executive Summary", "Key Findings", "Sources"]},
    {"name": "Meeting Notes",
     "sections": ["Attendees", "Discussion", "Decisions"]},
    {"name": "Project Status Report",
     "sections": ["Status", "Milestones", "Next Steps"]},
    {"name": "Freeform",
     "sections": ["Notes"]},
]
FORMATS = ("markdown", "json", "html")


def slugify(title):
    s = re.sub(r"[^A-Za-z0-9]+", "-", title.strip()).strip("-")
    return s or "untitled"


def yaml_quote(text):
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def clean_tag(tag):
    return re.sub(r"[^\w/-]", "", tag.strip())


def render_markdown(meta, sections, sources):
    fm = ["---",
          f"title: {yaml_quote(meta['title'])}",
          f"date: {meta['date']}",
          f"type: {yaml_quote(meta['type'])}"]
    if meta.get("category"):
        fm.append(f"category: {yaml_quote(meta['category'])}")
    tags = [clean_tag(t) for t in meta.get("tags", []) if clean_tag(t)]
    fm.append("tags: [" + ", ".join(tags) + "]")
    fm.append("---")
    out = fm + ["", f"# {meta['title']}", ""]
    for name, body in sections:
        out.append(f"## {name}")
        out.append("")
        out.append(body.strip() if body.strip() else "—")
        out.append("")
    if sources:
        out.append("## Sources")
        out.append("")
        for s in sources:
            out.append(f"- {s}")
        out.append("")
    out.append("---")
    out.append(f"*Generated {meta['date']} by MD Maker*")
    return "\n".join(out) + "\n"


def render_json(meta, sections, sources):
    obj = {
        "title": meta["title"],
        "date": meta["date"],
        "type": meta["type"],
        "category": meta.get("category") or None,
        "tags": [clean_tag(t) for t in meta.get("tags", []) if clean_tag(t)],
        "sections": {name: body for name, body in sections},
        "sources": sources,
        "generated_by": "MD Maker",
    }
    return json.dumps(obj, indent=2, ensure_ascii=False) + "\n"


def render_html(meta, sections, sources):
    parts = ["<!DOCTYPE html>",
             '<html lang="en"><head><meta charset="utf-8">',
             f"<title>{html.escape(meta['title'])}</title>",
             "<style>body{font-family:Georgia,serif;max-width:820px;margin:2rem auto;"
             "padding:0 1rem;background:#F8F0DF;color:#172A45}"
             "h1{border-bottom:2px solid #5A1414;padding-bottom:.3rem}"
             ".meta{color:#5A1414;font-size:.9rem}</style></head><body>",
             f"<h1>{html.escape(meta['title'])}</h1>",
             f'<p class="meta">{html.escape(meta["type"])} · {meta["date"]}'
             + (f' · {html.escape(meta["category"])}' if meta.get("category") else "")
             + "</p>"]
    for name, body in sections:
        parts.append(f"<h2>{html.escape(name)}</h2>")
        for para in (body.strip() or "—").split("\n\n"):
            parts.append(f"<p>{html.escape(para)}</p>")
    if sources:
        parts.append("<h2>Sources</h2><ul>")
        for s in sources:
            parts.append(f"<li>{html.escape(s)}</li>")
        parts.append("</ul>")
    parts.append(f"<hr><p><small>Generated {meta['date']} by MD Maker</small></p>")
    parts.append("</body></html>")
    return "\n".join(parts) + "\n"


RENDERERS = {"markdown": render_markdown, "json": render_json, "html": render_html}
EXT = {"markdown": ".md", "json": ".json", "html": ".html"}


def interactive(default_out="."):
    print("=" * 60)
    print("  MD Maker — choose a document type")
    print("=" * 60)
    for i, d in enumerate(DOCUMENTS, 1):
        print(f"  [{i}] {d['name']}")
    choice = input(f"Choose 1–{len(DOCUMENTS)}: ").strip()
    idx = int(choice) - 1 if choice.isdigit() and 1 <= int(choice) <= len(DOCUMENTS) else 0
    doc = DOCUMENTS[idx]
    title = input("Title: ").strip() or "Untitled"
    sections = []
    for name in doc["sections"]:
        if name == "Sources":
            continue
        val = input(f"{name} (Enter to skip): ").strip()
        sections.append((name, val))
    src_raw = input("Sources, one per line — blank line to finish:\n")
    sources = []
    while src_raw.strip():
        sources.append(src_raw.strip())
        src_raw = input()
    tags = [t for t in input("Tags (comma separated, optional): ").split(",") if t.strip()]
    category = input("Category (e.g. NEON or NEON/Meetings, optional): ").strip()
    fmt = input("Output format (markdown|json|html) [markdown]: ").strip().lower()
    if fmt not in FORMATS:
        fmt = "markdown"
    try:
        out_dir = input("Output folder [current folder]: ").strip()
    except EOFError:
        out_dir = ""
    meta = {"title": title, "date": date.today().isoformat(),
            "type": doc["name"], "tags": tags, "category": category}
    return meta, sections, sources, fmt, (os.path.expanduser(out_dir) if out_dir else default_out)


def from_args(a):
    doc = next((d for d in DOCUMENTS if d["name"].lower() == a.type.lower()), DOCUMENTS[-1])
    given = {}
    for item in a.section or []:
        if "=" in item:
            k, _, v = item.partition("=")
            given[k.strip()] = v
    sections = []
    for i, name in enumerate(doc["sections"]):
        if name == "Sources":
            continue
        body = given.get(name, "")
        if i == 0 and a.content and not body:
            body = a.content
        sections.append((name, body))
    if not sections and a.content:
        sections = [("Notes", a.content)]
    meta = {"title": a.title, "date": a.date or date.today().isoformat(),
            "type": doc["name"],
            "tags": [t for t in (a.tags or "").split(",") if t.strip()],
            "category": a.category or ""}
    return meta, sections, (a.source or []), a.format, os.path.expanduser(a.out)


def main():
    p = argparse.ArgumentParser(description="MD Maker — vault-standard document generator")
    p.add_argument("--type", default="Freeform", help="Document type: " +
                   ", ".join(d["name"] for d in DOCUMENTS))
    p.add_argument("--title", help="Document title (omit for interactive mode)")
    p.add_argument("--content", default="", help="Body text; lands in the first section")
    p.add_argument("--section", action="append",
                   help='"Section Name=text" — repeatable')
    p.add_argument("--source", action="append", help="A source line — repeatable")
    p.add_argument("--tags", default="", help="Comma-separated tags")
    p.add_argument("--category", default="", help="Category, e.g. NEON/Meetings")
    p.add_argument("--format", default="markdown", choices=FORMATS)
    p.add_argument("--date", default="", help="YYYY-MM-DD (default: today)")
    p.add_argument("--out", default=".", help="Output folder (default: current)")
    p.add_argument("--name", default="", help="Output filename override (no extension)")
    a = p.parse_args()

    if a.title:
        meta, sections, sources, fmt, out_dir = from_args(a)
    else:
        meta, sections, sources, fmt, out_dir = interactive(os.path.expanduser(a.out))

    rendered = RENDERERS[fmt](meta, sections, sources)
    os.makedirs(out_dir, exist_ok=True)
    fname = (a.name or slugify(meta["title"])) + EXT[fmt]
    path = os.path.join(out_dir, fname)
    with open(path, "w", encoding="utf-8") as f:
        f.write(rendered)
    print(f"Wrote {path} ({len(rendered)} bytes, {fmt})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
