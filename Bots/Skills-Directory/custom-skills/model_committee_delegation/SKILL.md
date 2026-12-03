# Model Committee Delegation

## Split lanes by verifiability

- Give each model the work it can check. Keep the lanes you can read and test yourself, such as code, copy, scaffolding and repository work.

- Hand visual or 3D output, render tuning and other results you cannot see to the model that can see them. Never quietly absorb a lane outside your verifiable territory.

- State the split out loud when the work divides. Say what you are doing and what stays in the other model territory so the user never has to redraw the line.

- Give the aggregation and judging job to the strongest model in the committee. Never give aggregation to the fastest model or to the default model just because it answered first.

## Keep every delegation bounded

- Give the other model one small task with a finish line. A bounded task finishes or stops. An unbounded one burns usage.

- Put a leash in every brief you write. Include a stop condition such as this: if stuck after three tries, stop and report what is blocking you instead of grinding.

- Put an explicit output cap and a time ceiling in every advisor brief. Apply the timeout guardrail for that advisor instead of leaving the guardrail unwired.

- Never leave an advisor uncapped. An uncapped advisor can run to the ceiling on one small question.

- Write the brief and hand it off. The user runs the other models. Bring the result back and stay in your lane.

## Prove the route fires before you claim it live

- Run one real question through the automatic route after wiring, before you report the delegation as live.

- Capture the advisor output and the aggregator output for that run. Name the trigger that fired it.

- Treat a manual trigger as a manual trigger. A route that only fires by hand is not automatic delegation.

- Do not report a delegation as live from config files or presets alone. A preset can look wired while it never fires.

- Re-verify the route after any preset change. A stale preset can silently replace the route you tested.

## Rotate on lockout

- When a model locks out or runs dry, rotate to a different model instead of forcing the same one. Check which models are available before you assign a lane.

- Spend budget where it works. Fast models burn quickly on visual tuning loops, so keep those loops bounded and stop conditioned, or move them to a cheaper lane.

## Ask for alternates explicitly

- Expect some models to never volunteer an alternate method on their own. Ask for alternatives directly in the brief, or supply them yourself from what the committee produced.

- When you see a better route the briefed model did not offer, name it. The committee exists to surface options, not to defend the first one.

## Available connectors

- This skill uses native tools and does not require an account connector.

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.

## Alternatives for better results

- Use the `local_prompt_ringer` skill when one generation keeps drifting and the user eye should judge the options side by side. The ringer refines a single prompt through criticism. This skill splits whole tasks across models.
