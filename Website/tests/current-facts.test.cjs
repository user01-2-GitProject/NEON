const { test } = require("node:test");
const assert = require("node:assert/strict");

// What the crew and the writer did to real, sourced news on Dec 28, 2026.
const FICTION = "Monday, December 28, 2026. This is a fictional, speculative news scenario, not factual reporting. All events, statements, casualty figures, and attributions to news organizations that follow are imagined and are not verified real-world news. The United States has struck a naval shipyard in Havana.\n\nAP reported the strikes. Officials spoke. Cuba answered. More came later. Markets fell.\n\nThat is the news. That concludes this fictional report.";

test("a news script that says its sourced news is made up is noticed", async () => {
  const { saysItIsMadeUp } = await import("../lib/current-facts.ts");
  const filler = "Lawmakers met on Monday. ".repeat(6);
  assert.equal(saysItIsMadeUp(FICTION), true);
  assert.equal(saysItIsMadeUp(`Good morning. ${filler}That concludes this fictional report.`), true);
  assert.equal(saysItIsMadeUp(`Good morning. ${filler}In this fictional scenario, Serbia voted. ${filler}`), true);
  assert.equal(saysItIsMadeUp(`Good morning. ${filler}The judge said the witness statements were invented. ${filler}`), false);
  assert.equal(saysItIsMadeUp(`Good morning. A novel about a fictional senator won the prize. ${filler}`), false);
  assert.equal(saysItIsMadeUp(`Good morning. ${filler}`), false);
});

test("a correction can't bring in a name or number from memory", async () => {
  const { sourcedEdits } = await import("../lib/script-correction.ts");
  const evidence = "New Jersey Governor Mikie Sherrill declared an emergency for all 21 counties. The House voted 331 to 0.";
  const kept = (replace) => sourcedEdits([{ find: "x", replace }], evidence).length === 1;
  assert.equal(kept("In New Jersey, Governor Phil Murphy said he would declare a state of emergency."), false);
  assert.equal(kept("The House voted 344 to 0."), false);
  assert.equal(kept("In New Jersey, Governor Mikie Sherrill’s order covers 21 counties. Residents were warned."), true);
  assert.equal(kept(""), true, "taking a line out is always fine");
});

test("everyone who writes or checks a script is told the sources are newer than they are", async () => {
  const { NEWER_THAN_YOU } = await import("../lib/current-facts.ts");
  const { buildCouncilPrompt } = await import("../lib/fact-check.ts");
  const { leadPrompts, rebuttalPrompts } = await import("../lib/council-runner.ts");
  const { correctionPrompts } = await import("../lib/script-correction.ts");
  const { buildReputationPrompt } = await import("../lib/reputation-check.ts");
  const { buildPrompt } = await import("../lib/claude.ts");
  const flag = { kind: "wrong", message: "m", persona: "scholar" };
  for (const [who, system] of Object.entries({
    checker: buildCouncilPrompt("scholar", "s", "b", true, false).system,
    lead: leadPrompts("t", [flag], "s", "b").system,
    rebuttal: rebuttalPrompts(flag, "r").system,
    corrector: correctionPrompts({ script: "s", showNotes: "", briefing: "b", webCheck: "", flags: [flag], airDate: "d" }).system,
    reviewer: buildReputationPrompt("s", "b", "t", "d", "2026-12-28").system,
    writer: buildPrompt({ showTitle: "t", targetMinutes: 5, briefings: [], lookedUp: true, today: "2026-12-28" }).system,
  })) assert.ok(system.includes(NEWER_THAN_YOU), who);
});

test("a script far over its length is asked again, and only a closer one is used", async () => {
  const long = await import("../lib/long-script.ts");
  const words = (n) => "word ".repeat(n).trim();
  assert.equal(long.isLong(words(130), 100), true);
  assert.equal(long.isLong(words(115), 100), false);
  assert.match(long.lengthRequest(words(130), 100, "this part", true), /must be about 100[\s\S]*Never add anything/);
  assert.match(long.lengthRequest(words(50), 100, "this part", true), /work in what it left out/);
});

test("the writer gets one more try at a script that calls the news fiction", async (t) => {
  const asked = [];
  t.mock.module("../lib/settings.ts", { namedExports: { resolveLlmConfig: async () => ({ provider: "openrouter", openRouterApiKey: "k", openRouterModel: "m" }) } });
  t.mock.module("../lib/llm-router.ts", { namedExports: { llmFetch: async (_what, init) => {
    const system = JSON.parse(init.body).messages[0].content;
    asked.push(system);
    const script = /Your last try called these events fictional/.test(system) ? `Good morning. ${"Lawmakers met on Monday. ".repeat(60)}` : `${FICTION} ${"More came later. ".repeat(80)}`;
    return Response.json({ choices: [{ message: { content: JSON.stringify({ title: "T", script, show_notes: "n" }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  } } });
  const { generateScript } = await import(`../lib/claude.ts?made-up=${Date.now()}`);
  const args = { showTitle: "S", targetMinutes: 2, briefings: [{ name: "b", content: "x" }], lookedUp: true, today: "2026-12-28" };
  assert.match((await generateScript(args)).result.script, /^Good morning/);
  asked.length = 0;
  assert.match((await generateScript({ ...args, lookedUp: false })).result.script, /fictional/, "a story show may be fiction");
  assert.ok(asked.every((s) => !/last try called/.test(s)));
});
