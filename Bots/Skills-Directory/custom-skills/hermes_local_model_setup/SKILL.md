# Hermes Local Model Setup

## Inventory what is installed

- Run `ollama list` first. It shows the models Ollama already has, with their sizes.

- Check `~/.lmstudio/models/` for LM Studio downloads. Listings can duplicate what Ollama has, so compare before downloading anything new.

- Search the filesystem for `*.gguf` files to catch models saved outside both tools. Trash folders and embed models do not count as usable chat or code models.

- Test a candidate with one tiny prompt before pulling anything. If the installed model answers fast and well, the download may be unnecessary.

## Find the real config

- Read `~/.hermes/config.yaml` for the agent settings. The provider blocks there hold the Ollama `default_model` and the `models` list, plus the primary and backup providers.

- Do not confuse it with `~/.config/Hermes`. That is the desktop app config and holds no agent settings. A lowercase `~/.config/hermes` path does not exist.

- Note any secondary endpoint such as the LM Studio server at `http://127.0.0.1:1234/v1`. It can serve as a backup provider when Ollama is busy.

## Pick the model for the hardware

- Match the model to the machine, not the ambition. A 7B coder model at about 5GB fits an 8GB machine. A 26B or 30B model does not fit that machine.

- Prefer Apache 2.0 licensed models for local use. They keep fine-tuning and redistribution options open.

- Use a small fast model for quick chat and a capable coder model for code. One model rarely serves both jobs well.

## Wire Hermes to the model

- Edit the provider block in `~/.hermes/config.yaml` to set the new `default_model` and update the `models` list. Keep the previous working model in the list as a fallback.

- Give the brain or orchestrator role the most capable model. Planning and judging output is the hardest job, so it gets the strongest model.

- Give worker roles specialist models. Chat workers get the fast small model, code workers get the coder model.

- Configure in the desktop app where that is easier than YAML, and keep the file as the source of truth afterward.

## Prove it works

- Run one small test task through the newly wired model, such as a tiny program with a known-correct behavior. Watch for platform bugs like Windows-only imports on Linux.

- When the model gets it wrong, correct it once and watch whether it iterates well. A model that fixes its own error on correction is worth keeping.

- Prove the setup locally before renting a VPS for 24/7 use. The remote box only earns its keep once the local wiring is solid.

- Time a trivial conversational question through the full agent prompt before you commit the model as the conversational brain. Ask one short question that needs one short answer, with every skill and tool description the agent will load in production, and record the wall clock time to a complete answer.

- Do not judge conversational speed from the bare model endpoint alone. A direct server test skips the full prompt the agent re-reads every round.

- Do not report a smaller prompt as a speed fix until the timed question proves it. A smaller prompt cuts re-reading, but slow decode can still leave a short answer minutes away.

- If the timed trivial question takes minutes to finish, keep the local model as a fallback only. Use a faster brain for conversation and keep the local model for emergencies and simple offline asks.

## Available connectors

- This skill uses native tools and does not require an account connector.

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.

## Alternatives for better results

- Use the `model_committee_delegation` skill when the work should split across several models instead of one local model. That skill assigns lanes by verifiability with a stop condition on every delegation. This skill wires one local model into the Hermes agent.
