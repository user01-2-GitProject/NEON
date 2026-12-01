# Browser Account Setup Verification

## Set one credential per service

- Request a separate secure card for each service and each account.

- Never reuse a password the user typed in chat.

- Tell the user the exact button to click and the exact account to use before each login step.

- Pause before any payment, bank, tax, or identity step and hand that step back to the user unless the user already authorized it for that service.

- Do not start an account recovery or password reset flow for an account whose existence is still unconfirmed.

## Prove creation before reporting it

- Open the new public profile, channel, or page URL yourself after creation.

- Open a known good account in the same check as a control, so a broken check cannot pass as a missing account.

- Report the account as created only when the public page loads with the requested name and handle.

- Accept no substitute handle, suffix, or spelling unless the user explicitly approves that exact alternative.

- Correct a prior created report plainly when the live check fails, and remove or fix any link that pointed to the failed account.

## Escalate browser trust instead of hammering

- Stop retrying the same browser step after the second identical failure and preserve the session state for the next route.

- Ask the user to try that same step once in the same tab as a control.

- Treat a failure by the user in the same tab as proof that the browser session is not trusted for that service, not as a reason to keep retrying.

- Move that creation to the service native app or to the user's own browser, then return to the agent steps that follow creation, such as developer enrollment or show claiming.

- Do not switch to a different sign-in route in the middle of a blocked flow unless the user chooses that route.

## Track each account separately

- Record each service separately with its requested handle, sign-in route, credential state, verification state, and public URL.

- Keep a parked creation parked until its own credential card or verification step is ready, and do not borrow another service card to move it.

- Report live, parked, and failed accounts as different states, with the next step and the owner of that step for each one.

## Available connectors

- [1Password](/opt/hatch/connectors/onepassword/CONNECTOR.md) for choosing a saved login when the user already has one for the service.

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.

## Alternatives for better results

- Start in the native app when the browser has already failed the same step for the user, because the app may be trusted where the browser session is not.

- Use the channels that are already live while a blocked creation waits, instead of holding all distribution for one account.

- Ask the user to name a fallback handle before a creation attempt, so an exact-or-stop result does not turn into an improvised variant.
