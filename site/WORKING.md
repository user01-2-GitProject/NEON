# Working rules for the mini-model builders

This folder is the NEON network website, built slowly and steadily by the
small models on the Bat (bat-lfm3 does the steady work; tiny-moe is a
one-shot consult for hard questions). Humans review; nothing here is rushed.

## Rules
- Work ONE task at a time from TASKS.md. Finish it, commit it, check it off.
- Commit to the `network-site` branch only. Never commit to `main`.
- Static files only: plain HTML and CSS, no build step, no JavaScript
  frameworks, no external dependencies. One page per file, kept small.
- Brand canon: palette crimson #5A1414, slate #172A45, gold #FFB612;
  header wordmark navy #0A192F on cream #F8F0DF with a crimson rule;
  Didone-style serif headlines (Georgia fallback is fine).
- The network name in anything a visitor reads as speech or branding is
  spaced letters: N E O N.
- Show facts (do not invent): District Daily Dose — daily, 8:00 AM ET,
  DC sports, hosts Sonny and Coach. 5:01 Diamond Hands — weekdays
  5:00 AM and 5:00 PM ET, markets, host Sterling with Dee's Culture Scan.
  Diamond Hands never gives financial advice and never makes a pick.
- Robot-made is network law and is stated openly on the site.
- If a task is unclear or too big, leave a note at the bottom of TASKS.md
  instead of guessing, and move to the next task.
