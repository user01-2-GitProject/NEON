# The Ringer Technique (Jimmy's method)

When Jimmy's prompts aren't landing, he doesn't re-roll — he takes the prompt to
every AI he has and asks politely for constructive criticism: what to add or edit
to make it clearer toward the vision. Then he runs the winner.

## Why it works on black boxes

Generative tools reinterpret; they don't copy. The failure mode is usually one
detail the model's prior overpowers (e.g. "burgundy and gold varsity jacket"
dragging white leather sleeves to gold). Critics spot the ambiguity the author
can't see.

## Clauses that fixed the 2026-10-12 avatar drift

The avatar tool went 0/5 on white leather sleeves across v1/v2 prompts, then 4/4
on v3 (Jimmy's ringer-refined version). The winning additions:

1. **Explicit material negation** — name the wrong outputs, not just the right
   one: "They must read as off-white leather, not gold, yellow, or tan."
2. **Reference-authority clause** — "If a written detail conflicts with the
   visible reference, follow the reference." Stops the model "correcting" the
   reference from its prior.
3. **Recognizable-detail fidelity** — "Do not replace it with a generic
   feather, letter, or number." Names the specific invention failure mode.
4. **Negative scope guards** — "Do not mirror patch placement, add extra
   patches or jersey numbers, or invent unseen cuffs and hem details."

## Asking the committee (Jimmy's wording pattern)

> "Please constructively criticize this prompt and suggest an addition or edit
> to make it clearer toward the vision: [prompt] + [reference image]"

Polite, specific, and asks for additions/edits — not a rewrite from scratch.

## Data discipline

Every ringer run logs: tool, prompt version, tries, hits/misses, refusals, and
which clause fixed it. File lives next to the work, e.g.
`~/workspace/avatars/review/varsity-jacket-avatar-prompt-v1.md`.
