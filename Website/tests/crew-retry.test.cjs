const { test } = require("node:test");
const assert = require("node:assert/strict");

// On Dec 29 one bad answer after the checkers had started left Political Coffee
// Break with no verdict at all, and it missed 6:30 AM.
const flag = (kind = "missing-context") => JSON.stringify({ notes: [{ kind, message: "Needs context", excerpt: "The senate met." }] });
const clean = JSON.stringify({ notes: [] });

async function crew({ checker = () => clean, lead = () => JSON.stringify({ decisions: [0, 1].map((id) => ({ id, uphold: false, reason: "Fine.", source: "https://example.test/a" })) }) } = {}) {
  const { runCrew } = await import("../lib/council-runner.ts");
  const calls = { checker: 0, lead: 0, again: 0 };
  const fetchImpl = async (_url, init) => {
    const system = JSON.parse(init.body).messages[0].content;
    if (/could not be read/.test(system)) calls.again++;
    const content = /You raised a fact-check flag/.test(system) ? '{"agrees":true}'
      : /"decisions"/.test(system) ? lead(calls.lead++) : checker(calls.checker++);
    if (content instanceof Error) throw content;
    return Response.json({ choices: [{ message: { content } }] });
  };
  return { calls, out: await runCrew({ script: "The senate met.", briefing: "https://example.test/a The senate met.", apiKey: "k", fetchImpl, models: { quickdraw: "q", scholar: "s", lead: "l" } }).catch((err) => err) };
}

test("one unreadable or failed answer is asked for again", async () => {
  const garbled = await crew({ checker: (n) => (n === 0 ? "Sorry, here are my notes" : clean) });
  assert.equal(garbled.out.verdict, "pass");
  assert.equal(garbled.calls.checker, 3);
  assert.equal(garbled.calls.again, 1);
  const slow = await crew({ checker: () => flag(), lead: (n) => (n === 0 ? new Error("timed out") : JSON.stringify({ decisions: [0, 1].map((id) => ({ id, uphold: false, reason: "Fine." })) })) });
  assert.equal(slow.out.verdict, "pass");
  assert.equal(slow.calls.lead, 2);
});

test("an answer that stays unreadable still holds the episode", async () => {
  assert.match(String((await crew({ checker: () => "no" })).out), /invalid notes/);
  const lead = await crew({ checker: () => flag("wrong"), lead: () => "no" });
  assert.equal(lead.out.verdict, "fail", "a Lead who decides nothing upholds everything");
  assert.equal(lead.calls.lead, 2);
});

test("a flag under a kind of its own is still a flag", async () => {
  const { out } = await crew({ checker: () => flag("misleading"), lead: () => JSON.stringify({ decisions: [0, 1].map((id) => ({ id, uphold: true, reason: "Yes." })) }) });
  assert.equal(out.verdict, "fail");
  assert.equal(out.upheld[0].kind, "unsupported");
});
