// Dec 25, 2026: Never Hurt a Fly was held because the reputation manager
// didn't know today's date (it called a February 2026 report "impossible"),
// the script said "the briefing names the report" out loud, and the crew
// flagged "earlier in 2026" as wrong for sounding recent.
const { test } = require("node:test");
const assert = require("node:assert/strict");

test("the reputation manager is told the air date", async () => {
  const { buildReputationPrompt } = await import("../lib/reputation-check.ts");
  const p = buildReputationPrompt("Script", "Sources", "Never Hurt a Fly", "True crime", "2026-12-25");
  assert.match(p.system, /TODAY'S DATE \(the day this episode airs\): 2026-12-25/);
  assert.match(p.system, /Never call a date wrong or impossible because it is later than what you know/);
  assert.doesNotMatch(buildReputationPrompt("S", "B", "T", "D").system, /TODAY'S DATE/);
});

test("the script check catches the writer reading out its sources", async () => {
  const { checkScript } = await import("../lib/script-check.ts");
  const leak = "The briefing names the report but does not provide its findings. That is all for today.";
  assert.ok(checkScript(leak, 1).some((i) => i.kind === "behind-the-scenes"));
  const news = "At the briefing, the spokesman took questions. That is all for today.";
  assert.ok(!checkScript(news, 1).some((i) => i.kind === "behind-the-scenes"));
});
