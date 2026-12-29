const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { freeFetch, FREE_MODELS, FREE_WRITER, FREE_CHECKERS, wakeAll } = require("../lib/free-models.ts");
beforeEach(wakeAll);
const { llmFetch } = require("../lib/llm-router.ts");

const init = (over = {}) => ({
  method: "POST", headers: { Authorization: "Bearer k" },
  body: JSON.stringify({ model: FREE_WRITER, max_tokens: 100, temperature: 0, messages: [], ...over }),
});
const say = (content, finish_reason = "stop") => Response.json({ choices: [{ finish_reason, message: { content } }] });

function sender(answer) {
  const bodies = [];
  return { bodies, send: async (_url, i) => { const b = JSON.parse(i.body); bodies.push(b); return answer(b, bodies.length); } };
}

test("the writer and the three checkers are four different free models", () => {
  const seats = [FREE_WRITER, ...Object.values(FREE_CHECKERS)];
  assert.equal(new Set(seats).size, 4);
  for (const m of [...seats, ...FREE_MODELS]) assert.match(m, /:free$/);
});

test("the model asked for answers, with room to think", async () => {
  const { bodies, send } = sender(() => say("hi"));
  const res = await freeFetch("writer", init(), { send });
  assert.equal((await res.json()).choices[0].message.content, "hi");
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].model, FREE_WRITER);
  assert.ok(bodies[0].max_tokens >= 16_000);
  assert.equal("temperature" in bodies[0], false);
});

test("a model that is gone, silent, cut off or off its format is passed over for another free one", async () => {
  const bad = [() => new Response("no", { status: 404 }), () => say(" "), () => say('{"a":', "length"), () => say("Sure! Here you go"), () => Response.json({ error: { message: "x" } })];
  const { bodies, send } = sender((_b, n) => (bad[n - 1] ? bad[n - 1]() : say('{"a":1}')));
  const res = await freeFetch("council", init({ model: FREE_CHECKERS.lead }), { send, usable: (t) => t.startsWith("{") });
  assert.equal((await res.json()).choices[0].message.content, '{"a":1}');
  assert.equal(bodies[0].model, FREE_CHECKERS.lead);
  assert.deepEqual(new Set(bodies.map((b) => b.model)), new Set(FREE_MODELS));
});

test("over the shared limit it waits and asks the same model once more", async () => {
  const waits = [];
  const { bodies, send } = sender((_b, n) => (n === 1 ? Response.json({ error: { message: "Rate limit exceeded: free-models-per-min." } }, { status: 429 }) : say("ok")));
  await freeFetch("writer", init(), { send, wait: async (ms) => { waits.push(ms); } });
  assert.equal(waits.length, 1);
  assert.deepEqual(bodies.map((b) => b.model), [FREE_WRITER, FREE_WRITER]);
});

test("when none answers it stops, and never asks a paid model", async () => {
  const { bodies, send } = sender(() => new Response("", { status: 503 }));
  await assert.rejects(freeFetch("writer", init(), { send }), /No free AI model answered/);
  assert.equal(bodies.length, FREE_MODELS.length);
  assert.ok(bodies.every((b) => b.model.endsWith(":free")));
  const only = sender(() => new Response("", { status: 503 }));
  await assert.rejects(freeFetch("factcheck", init(), { send: only.send, only: true }));
  assert.equal(only.bodies.length, 1);
});

test("one question can't use up the whole run", async () => {
  let clock = 0;
  const { bodies, send } = sender(() => { clock += 100_000; throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); });
  await assert.rejects(freeFetch("writer", init(), { send, now: () => clock }), /in time/);
  assert.ok(bodies.length <= 3);
});

test("live rooms keep their own list, and a paid model that was picked is left alone", async () => {
  const live = sender(() => new Response("", { status: 500 }));
  assert.equal((await llmFetch("live", init(), { send: live.send, route: null })).status, 500);
  assert.equal(live.bodies.length, 1);
  const paid = sender(() => new Response("", { status: 500 }));
  assert.equal((await llmFetch("writer", init({ model: "openai/gpt-6-luna" }), { send: paid.send, route: null })).status, 500);
  assert.deepEqual(paid.bodies.map((b) => b.model), ["openai/gpt-6-luna"]);
});

test("the daily check saves who answered, once a day", async () => {
  const { useDriver } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  const { setSettings, getSettings } = require("../lib/settings.ts");
  const { checkFreeModels, FREE_CHECK_SETTING } = require("../lib/free-models-check.ts");
  useDriver(createSqliteClient(":memory:"));
  await setSettings({ openrouter_api_key: "k" });
  let calls = 0;
  const send = async (u, i) => {
    if (!String(u).includes("openrouter.ai")) return new Response("", { status: 404 });
    calls++;
    return JSON.parse(i.body).model === FREE_WRITER
      ? Response.json({ error: { message: "No endpoints found matching your data policy" } }, { status: 404 })
      : say("ready");
  };
  const t = Date.parse("2026-12-29T18:05:00Z");
  const models = await checkFreeModels(send, t);
  assert.match(models[FREE_WRITER], /^404: No endpoints/);
  assert.match(models[FREE_CHECKERS.lead], /^ok/);
  assert.equal(JSON.parse((await getSettings())[FREE_CHECK_SETTING]).models[FREE_WRITER], models[FREE_WRITER]);
  assert.equal(await checkFreeModels(send, t + 3_600_000), null);
  assert.equal(calls, FREE_MODELS.length);
});

test("an episode that used up its money is finished on the free models", async () => {
  const { trackCosts, MAX_EPISODE_USD } = await import("../lib/cost-log.ts");
  for (const [spent, model] of [[MAX_EPISODE_USD - 0.01, "a/paid"], [MAX_EPISODE_USD, FREE_WRITER]]) {
    const { bodies, send } = sender(() => say("hi"));
    const sql = async (strings) => (/^select/.test(strings[0]) ? [{ usd: spent }] : []);
    await trackCosts(sql, "r1", () => llmFetch("council", init({ model: "a/paid" }), { send, route: null }));
    assert.deepEqual(bodies.map((b) => b.model), [model]);
  }
});

test("busy models are passed over at once, and asked last for the next five minutes", async () => {
  let clock = 0;
  const up = ["nvidia/nemotron-3.5-super-vl:free", "nvidia/nemotron-3.5-lightning:free"];
  const answer = (b) => (up.includes(b.model) ? say("ok") : Response.json({ error: { message: "Provider returned error" } }, { status: 429 }));
  const wait = async () => assert.fail("no waiting for a busy maker");
  const ask = async (job, model) => {
    const t = sender(answer);
    await freeFetch(job, init({ model }), { send: t.send, now: () => clock, wait });
    return t.bodies.map((b) => b.model);
  };
  assert.deepEqual(await ask("writer", FREE_WRITER), [FREE_MODELS[0], FREE_MODELS[1], up[0]]);
  assert.deepEqual(await ask("writer", FREE_WRITER), [up[0]], "straight to the one that answers");
  assert.deepEqual(await ask("council", FREE_CHECKERS.scholar), [up[1]], "a checker's stand-in isn't the writer's");
  clock = 6 * 60_000;
  assert.equal((await ask("writer", FREE_WRITER))[0], FREE_WRITER, "asked again later");
});

test("when every model is resting they are still asked", async () => {
  const bad = sender(() => new Response("", { status: 503 }));
  await assert.rejects(freeFetch("writer", init(), { send: bad.send }));
  const { bodies, send } = sender(() => say("ok"));
  await freeFetch("writer", init(), { send });
  assert.deepEqual(bodies.map((b) => b.model), [FREE_WRITER]);
});
