const { test } = require("node:test");
const assert = require("node:assert/strict");
const r = require("../lib/resources.ts");

const FREE = { ...r.FREE_RESOURCES, freeModels: ["z-ai/glm-5.3:free", "prime-intellect/intellect-4:free"] };
const PREMIUM = { ...FREE, kind: "premium" };
const body = (over) => ({ method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "hi" }], ...over }) });
const answer = (content = "Hello there.") => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { cost: 0 } }));
/** Records which models were asked. */
const sender = (reply = () => answer()) => {
  const asked = [];
  return { asked, send: async (_url, init) => { const { model } = JSON.parse(init.body); asked.push(model); return reply(model); } };
};

test("a standard episode can't send a paid request, however it is dressed up", async () => {
  await r.withResources(FREE, async () => {
    const { asked, send } = sender();
    const locked = r.freeOnlySend(send);
    for (const over of [
      { model: "deepseek/deepseek-v4.1-flash" }, {}, { model: "z-ai/glm-5.3" },
      { model: "z-ai/glm-5.3:free", models: ["paid/one"] }, { model: "z-ai/glm-5.3:free", plugins: [{ id: "web" }] }, { model: "z-ai/glm-5.3:free", tools: [{}] },
    ]) await assert.rejects(locked("https://x", body(over)), r.PaidResourceError);
    await assert.rejects(locked("https://x", { body: "not json" }), r.PaidResourceError);
    // Free, but not one we may use for members: never asked.
    assert.equal((await locked("https://x", body({ model: "nvidia/nemotron-3.5-lightning:free" }))).status, r.NOT_ALLOWED_STATUS);
    assert.deepEqual(asked, []);
    assert.equal((await locked("https://x", body({ model: "z-ai/glm-5.3:free" }))).status, 200);
  });
  // Outside a member's standard episode nothing changes.
  const { send } = sender();
  assert.equal(r.freeOnlySend(send), send);
  await r.withResources(PREMIUM, async () => assert.equal(r.freeOnlySend(send), send));
});

test("the writer: free for a standard episode, the paid one for premium, whatever Settings says", async () => {
  const { writerModel, FREE_WRITER, WRITER_MODEL } = require("../lib/free-models.ts");
  assert.equal(writerModel("some/expensive-model"), "some/expensive-model");
  await r.withResources(FREE, async () => assert.equal(writerModel("some/expensive-model"), FREE_WRITER));
  await r.withResources(PREMIUM, async () => assert.equal(writerModel("some/expensive-model"), WRITER_MODEL));
});

test("every AI job of a standard episode ends up at an allowed free model", async () => {
  const { llmFetch } = require("../lib/llm-router.ts");
  for (const model of ["deepseek/deepseek-v4.1-flash", "nvidia/nemotron-3.5-lightning:free"]) {
    const { asked, send } = sender();
    await r.withResources(FREE, () => llmFetch("script", body({ model, plugins: [{ id: "web" }] }), { send, route: { baseUrl: "http://hermes", model: "paid" } }));
    assert.equal(asked.length, 1);
    assert.ok(FREE.freeModels.includes(asked[0]), asked[0]);
  }
});

test("no free answer means wait, and a paid stand-in is never asked", async () => {
  const { freeFetch } = require("../lib/free-models.ts");
  const { asked, send } = sender(() => new Response("busy", { status: 503 }));
  const err = await r.withResources(FREE, () => freeFetch("script", body({ model: "z-ai/glm-5.3:free" }), { send, wait: async () => {} })).then(() => null, (e) => e);
  assert.ok(r.outOfFreeCapacity(err), String(err));
  assert.ok(asked.length > 0 && asked.every((m) => FREE.freeModels.includes(m)), asked.join());
  assert.equal(r.outOfFreeCapacity(new r.PaidResourceError("x")), true);
  assert.equal(r.outOfFreeCapacity(new Error("The script was empty.")), false);
});

test("the fact-check crew's paid models are never part of a member's plan", async () => {
  process.env.COUNCIL_LEAD_MODEL = "some/expensive-model";
  try {
    const { crewModels } = require("../lib/council-runner.ts");
    const { FREE_CHECKERS } = require("../lib/free-models.ts");
    assert.equal(crewModels().lead, "some/expensive-model");
    for (const kind of [FREE, PREMIUM]) await r.withResources(kind, async () => assert.deepEqual(crewModels(), { ...FREE_CHECKERS }));
  } finally {
    delete process.env.COUNCIL_LEAD_MODEL;
  }
});

test("cloned voices need minutes set aside: a premium episode alone doesn't open them", async () => {
  assert.equal(r.mayUseClonedVoices(), false);
  await r.withResources(PREMIUM, async () => assert.equal(r.mayUseClonedVoices(), false));
  await r.withResources({ ...PREMIUM, clonedVoices: true }, async () => assert.equal(r.mayUseClonedVoices(), true));
});

test("the limits follow the work through everything it waits for, and don't leak", async () => {
  await Promise.all([
    r.withResources(FREE, async () => { await new Promise((d) => setTimeout(d, 5)); assert.equal(r.freeOnly(), true); }),
    r.withResources(undefined, async () => { await new Promise((d) => setTimeout(d, 1)); assert.equal(r.freeOnly(), false); }),
  ]);
  assert.equal(r.forMember(), false);
});
