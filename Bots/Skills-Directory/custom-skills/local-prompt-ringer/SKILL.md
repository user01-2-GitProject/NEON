# Prompt Ringer

## Freeze the failure before rolling again

- Save the current prompt as a versioned file with the exact miss written beside it.

- Record what was asked, what came back, and how many tries produced the same miss.

- Stop rolling the same prompt again after the second identical miss.

- Check the base generation, reference image, and reference sheet for the missing detail before any new roll.

- Treat a detail missing from the base as a base problem, not a prompt problem, and fix the base first.

## Run the critic round

- Give the user the current prompt in a code block with any reference images.

- Ask each critic for additions or edits that make the prompt clearer toward the vision.

- Ask for additions or edits, not a rewrite from scratch.

- Do not simulate the committee yourself, because the freeze, the handoff, and the verbatim feed are the agent job.

- Save the returned winner as the next version with a note on what changed and why.

## Feed the winner back verbatim

- Pass the winning prompt to the tool exactly as written, with no restating, summarizing, or enriching.

- Pair the winning prompt with the same reference image used in the critic round for avatar work.

- Log the tool, the prompt version, the tries, the hits, the misses, and any refusals.

- Log which clause fixed the failure, so later runs can reuse it.

## Compare side by side when judgment matters

- Build a labeled montage, diff, or list when the user eye would beat an agent decision.

- Let the user pick the winner from the comparison before changing a permanent setting.

- Prefer editing a strong base generation to change an outfit while preserving identity, rather than generating a new character from scratch.

## Use the clauses that fix drift

- Add explicit material negation that names the wrong outputs, not only the right one.

- Add a reference authority clause that tells the tool to follow the visible reference when written detail conflicts with it.

- Add a fidelity clause that names recognizable details the tool must not replace with a generic version.

- Add negative scope guards that name the extra patches, numbers, or unseen details the tool must not invent.

## Available connectors

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.

## Alternatives for better results

- Use the `model_committee_delegation` skill when a whole task should split across models by lane, not only one prompt through critics.

- Try one targeted clause change when a full critic round stalls, and log whether that clause moved the result.

- Keep the previous working prompt saved as a fallback and restore it if a new version looks or sounds worse.
