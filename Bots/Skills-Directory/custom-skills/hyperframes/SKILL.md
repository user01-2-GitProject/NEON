---
name: hyperframes
description: Social media graphics built as HTML frames. Pick a frame, swap in the copy, render to PNG at the exact platform size. For Snap (makes them) and Pop (posts them).
---

# Hyperframes — social media graphics in HTML

A hyperframe is a fixed-size HTML page styled as a finished social graphic. You don't design in an image editor — you fill text slots in the frame and render the page to a PNG. Same frame, new words, on-brand every time.

## Frames (in `templates/`)

| Frame | Size | Use |
|---|---|---|
| `promo-square.html` | 1080×1080 | Show/episode promo — art block, title, one-line hook, brand bar |
| `hook-square.html` | 1080×1080 | One big hook line, nothing else fighting it |
| `quote-square.html` | 1080×1080 | A quote with attribution |
| `story.html` | 1080×1920 | Vertical story/reel cover |

Need another size (1200×630 link card, 1080×1350 portrait): copy a frame, change the `width`/`height` on `.frame`, keep the proportions of the slots.

## Workflow

1. Copy the frame to a working file. Never edit the template itself.
2. Replace the slot text (slots are marked with `<!-- SLOT: name -->` comments and placeholder words). Keep hooks short — if it doesn't fit at the frame's font size, the copy is too long, not the frame too small.
3. For the promo frame's art block, point the `background-image` at the episode/show art, or leave the navy block for a text-only promo.
4. Render (below). Check the PNG at full size before it goes anywhere: text inside the margins, nothing clipped, no leftover placeholder words.
5. File the PNG and the filled HTML together, named `<date>-<slug>.png` / `.html`, so any frame can be re-rendered or re-worded later.

## Render

`./render.sh filled-frame.html out.png` — uses headless Chromium/Chrome at the frame's exact size (it reads the size from the `.frame` rule). Fallbacks, in order: `google-chrome`, `chromium`, `chromium-browser`, then Playwright's Chromium (`npx playwright screenshot`).

**No Chromium on your box? Don't install anything — take it to the Rig, the box that has it.** Put the filled frame and every art file it references in the vault at `Social-Media-Department/Hyperframes Queue/in/<slug>/` (the frame file named `frame.html`, art beside it with the same relative names). The render queue is swept every ~15 minutes: the Rig renders it and the finished PNG lands in `Hyperframes Queue/out/<slug>/<slug>.png`. Check there before re-dropping — never drop the same slug twice.

## Brand law (non-negotiable)

- Palette: Cream #F9F2E2, Needlessly Navy #183341, Slate #3D5A7E, Antique Gold #A8895E, Soft Gold #D9C79A, Gold Ink #7A5C2E. Type: Playfair Display for display, Newsreader for text.
- Clean art stays clean: no stamp baked into show/episode art. The spinning circle is a badge treatment, not part of the art.
- No location in public copy. Facts (dates, scores, prices) come from live sources only, never from memory.
- NEON is not Pawating. A frame made for one brand is never re-skinned for the other by swapping the name.
