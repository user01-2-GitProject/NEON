# Voice Language Pipeline Check

## Check the language setting first

- Open the voice configuration that actually governs the voice and read the language assigned to that voice.

- Compare the assigned language with the language of the text that sounds wrong and note any mismatch before changing anything else.

- Treat a mismatch as the prime suspect when one language sounds wrong while another language sounds right.

- Leave accent, speed, and blend settings untouched until the language setting is checked.

- If the configuration supports a different pipeline per language, set each language to its own pipeline and keep the untouched language exactly as it was.

## Prove the fix through the real voice path

- Render the same test sentence through the actual voice system the user hears, not through a standalone test script.

- Use a sentence that covers the complaint, with names, times, and ordinary words in the affected language.

- Compare the new rendering with the specific mangling the user reported before calling the fix done.

- Test the other language with its own sentence and confirm it still sounds as it did before the change.

## Offer takes and wire only the winner

- Offer the straight fix first as the live candidate.

- Offer a slower take and a blended take only as labeled alternatives beside the straight fix.

- Ask the user to pick one take and wait for that pick before changing the permanent setting.

- Wire the picked take in as the permanent setting only after the user chooses it.

- If the user hears the voice through a second app, check whether that app uses a separate voice system before promising the fix there too.

## Available connectors

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.

## Alternatives for better results

- Ask the user which language sounded wrong and in what way before opening any configuration, so the test sentence covers the real complaint.

- Keep the previous working setting saved as a fallback and restore it if the new pipeline sounds worse to the user.

- Use the `spoken_audio` skill when the job is simply sending a voice note, not diagnosing a voice.
