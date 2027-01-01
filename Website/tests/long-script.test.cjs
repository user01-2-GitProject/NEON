// Long scripts are written in parts and come out as one episode.
const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

let answer;
const asked = [];
mock.module("../lib/settings.ts", { namedExports: { resolveLlmConfig: async () => ({ provider: "openrouter", openRouterApiKey: "k", openRouterModel: "m" }) } });
mock.module("../lib/llm-router.ts", {
  namedExports: {
    llmFetch: async (job, init) => {
      const { messages } = JSON.parse(init.body);
      const ask = { job, system: messages[0].content, user: messages[1].content };
      // These parts are a few words long; being asked for more has its own test
      // (tests/episode-length.test.cjs).
      const longer = /Your last try at/.test(ask.user);
      if (!longer) asked.push(ask);
      const out = longer ? { script: "UNCHANGED" } : await answer(ask);
      return Response.json({ choices: [{ message: { content: typeof out === "string" ? out : JSON.stringify(out) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
    },
  },
});

const args = { showTitle: "History Hour", showDescription: "d", targetMinutes: 60, wordsPerMinute: 125, briefings: [{ filename: "b.md", content_md: "Facts." }] };
const partOf = (ask) => Number(/writing part (\d+) of/.exec(ask.system)?.[1] ?? 0);
const outline = { title: "The Long Story", show_notes: "Notes.", parts: ["one", "two", "three", "four", "five"] };
const body = (n) => `Part ${n} opens on its own story here. It has a middle that says something. It ends on the point of story ${n}.`;
const start = async (fn) => {
  asked.length = 0;
  answer = fn;
  return (await import("../lib/claude.ts")).generateScript;
};

test("a ten-minute episode is still written in one go", async () => {
  const generateScript = await start(() => ({ title: "T", script: "Hello.", show_notes: "n" }));
  await generateScript({ ...args, targetMinutes: 10 });
  assert.equal(asked.length, 1);
  assert.match(asked[0].system, /Open with a brief intro/);
  assert.match(asked[0].user, /title, script, show_notes/);
});

test("an hour is outlined, written in five parts and joined in order as one script", async () => {
  let open = 0;
  let most = 0;
  const generateScript = await start(async (ask) => {
    const n = partOf(ask);
    if (!n) return outline;
    most = Math.max(most, ++open);
    await new Promise((r) => setTimeout(r, 20 - n * 3)); // later parts finish first
    open--;
    return { script: body(n) };
  });
  const out = await generateScript(args);
  assert.equal(out.result.script, [1, 2, 3, 4, 5].map(body).join("\n"));
  assert.equal(out.result.title, "The Long Story");
  assert.equal(asked.length, 6);
  assert.equal(most, 5, "the parts are written side by side");
  assert.ok(asked.every((a) => a.job === "writer"), "every call is logged as writing");
  assert.deepEqual([out.inputTokens, out.outputTokens, out.model], [110, 55, "m"], "asking for more is counted too");

  const rules = asked.slice(1).sort((a, b) => partOf(a) - partOf(b)).map((a) => a.system);
  assert.match(rules[0], /Open with a brief intro/);
  for (const r of rules.slice(1)) assert.match(r, /already under way.*No greeting/);
  for (const r of rules.slice(0, 4)) assert.match(r, /No sign-off/);
  assert.match(rules[4], /Close with a short outro/);
  assert.match(rules[2], /this part is about 1479 words/);
});

test("a part that greets or signs off is asked again, and trimmed if it still does", async () => {
  const generateScript = await start((ask) => {
    const n = partOf(ask);
    if (!n) return outline;
    if (n === 1) return { script: `Welcome to History Hour. ${body(1)}` };
    if (n === 5) return { script: `${body(5)} Thanks for listening.` };
    const again = /broke the rule/.test(ask.user);
    if (n === 2) return { script: again ? body(2) : `Welcome back, everyone! ${body(2)}` };
    if (n === 3) return { script: `${body(3)} That's all for today. See you next time!` };
    return { script: body(4) };
  });
  const { result } = await generateScript(args);
  assert.equal(result.script, [`Welcome to History Hour. ${body(1)}`, body(2), body(3), body(4), `${body(5)} Thanks for listening.`].join("\n"));
  assert.equal(asked.length, 8, "only parts 2 and 3 were asked again");
});

test("trimming a labelled line keeps the speaker, and drops a turn left empty", async () => {
  const { trimSeams } = await import("../lib/long-script.ts");
  // Dec 31, 2026: this one was followed by paper being introduced all over again.
  assert.equal(trimSeams("Ben: The gears divide it up.\nAna: How did ideas get out of our heads? That's the story of paper, and it's next.", 0, 2), "Ben: The gears divide it up.\nAna: How did ideas get out of our heads?");
  const fine = "Ana: The bridge comes next to the mill.\nBen: Nobody knew what came next, and you never know what comes next.";
  assert.equal(trimSeams(fine, 0, 2), fine);
  assert.equal(trimSeams("Ana: Welcome back!\nBen: Hi everyone. The dam broke at noon.\nAna: It did.", 1, 3), "Ben: The dam broke at noon.\nAna: It did.");
  // Words like these in the body are left alone.
  const mid = "A one. B two. C three. The king said goodbye. D four. E five. F six.";
  assert.equal(trimSeams(mid, 1, 3), mid);
});

test("one bad answer is asked again; two in a row fail the run", async () => {
  let bad = 1;
  const flaky = (ask) => {
    const n = partOf(ask);
    if (!n) return outline;
    if (n === 4 && bad-- > 0) return "sorry, I can't";
    return { script: body(n) };
  };
  const generateScript = await start(flaky);
  assert.match((await generateScript(args)).result.script, /story 4\./);
  bad = 2;
  await assert.rejects(generateScript(args));
});

test("a rewrite of a long script touches only the parts with a problem", async () => {
  const generateScript = await start((ask) => {
    const n = partOf(ask);
    if (!n) return /Fix the title/.test(ask.user) ? { title: "Fixed Title", show_notes: "Notes." } : outline;
    return { script: n === 3 ? "A corrected third part. It is right now." : "UNCHANGED" };
  });
  const parts = [1, 2, 3, 4, 5].map((n) => `${body(n)} ${body(n)}`);
  const previous = { title: "Old", show_notes: "Notes.", script: parts.join("\n") };
  const { result } = await generateScript({ ...args, previous, fixNotes: "The third story has the wrong year." });
  assert.equal(result.script, [parts[0], parts[1], "A corrected third part. It is right now.", parts[3], parts[4]].join("\n"));
  assert.equal(result.title, "Fixed Title");
  assert.equal(asked.length, 6);
  assert.ok(asked.slice(0, 5).every((a) => a.user.includes("wrong year") && a.user.includes(body(5))), "every part sees the whole draft");
});

test("a finished script is cut back into parts without losing a word", async () => {
  const { splitScript } = await import("../lib/long-script.ts");
  const one = Array.from({ length: 300 }, (_, i) => `Sentence ${i} is here.`).join(" ");
  const parts = splitScript(one, 5);
  assert.equal(parts.length, 5);
  assert.equal(parts.join(" "), one);
  assert.ok(parts.every((p) => p.length < one.length / 4));
});

test("the whole of a long script reaches the reputation and proofreading checks", async () => {
  const { buildReputationPrompt } = await import("../lib/reputation-check.ts");
  const { buildQaPrompt } = await import("../lib/script-qa.ts");
  const script = `${"Words go here. ".repeat(6000)}THE VERY END`;
  assert.match(buildReputationPrompt(script, "", "T", "d").user, /THE VERY END/);
  assert.match(buildQaPrompt(script).user, /THE VERY END/);
});
