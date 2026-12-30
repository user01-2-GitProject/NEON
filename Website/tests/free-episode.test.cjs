// A member's standard episode from "Create" to script with everything real
// except the network: whatever it asks for, no request may cost money.
const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

// Nobody waits for real between tries.
const later = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => later(fn, ms >= 1000 ? 1 : ms, ...args);

mock.module("../sentry.server.config.ts", { namedExports: { captureServerException: () => {} } });
const { addShow, fresh } = require("./helpers/members.cjs");
const m = require("../lib/membership.ts");
const q = require("../lib/free-queue.ts");
const { generateEpisode } = require("../lib/generate.ts");
const { runGenerationInBackground } = require("../lib/run-generation.ts");

const SENTENCES = ["Bees dance to point at flowers.", "The angle is the direction from the sun.", "The length says how far to fly.", "Older bees teach it to the young ones.", "Rain keeps the whole hive at home."];
const SCRIPT = Array.from({ length: 60 }, (_, i) => `${SENTENCES[i % 5]} That was thought number ${i + 1} about them.`).join("\n\n");

/** Stands in for the network. `reply(model)` is the AI's answer or a status. */
function network(reply) {
  const models = [];
  const real = global.fetch;
  global.fetch = async (url, init) => {
    const { host } = new URL(String(url));
    if (host !== "openrouter.ai") return new Response("", { status: 404 }); // news and Wikipedia: nothing today
    const { model } = JSON.parse(String(init.body));
    models.push(model);
    const answer = reply(model);
    if (typeof answer === "number") return new Response("busy", { status: answer });
    return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: answer } }], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0 } }));
  };
  return { models, restore: () => { global.fetch = real; } };
}

async function ask() {
  process.env.OPENROUTER_API_KEY = "or-key";
  const sql = await fresh();
  // The settings NEON's own shows use must not matter here.
  const { setSettings } = require("../lib/settings.ts");
  await setSettings({ llm_provider: "openrouter", openrouter_model: "some/expensive-model", tts_provider: "elevenlabs" });
  const show = await addShow("ann", { minutes: 5 });
  const run = await m.takeEpisode(sql, await m.memberState(sql, "ann", await m.getMembershipConfig()), { userId: "ann", showId: show, kind: "standard", minutes: 5 });
  const make = () => q.pumpFreeQueue(sql, (r) => runGenerationInBackground(r.id, () => generateEpisode(r.show_id, "external", undefined, undefined, r.id)));
  return { sql, run, make };
}

test("everything a standard episode asks goes to an allowed free model", async () => {
  const { sql, run, make } = await ask();
  // One answer with every field: the writer, the look-up and the checks each read theirs.
  const net = network(() => JSON.stringify({ title: "How bees dance", description: "Bees point at flowers.", script: SCRIPT, notes: [], grade: "A", verdict: "pass", rewrite_guidance: "" }));
  try { await make(); } finally { net.restore(); }
  const { freeModels } = await m.getMembershipConfig();
  assert.ok(net.models.length > 0, "it did ask");
  assert.deepEqual(net.models.filter((id) => !freeModels.includes(id)), []);
  const [{ n }] = await sql`select count(*) as n from llm_calls where run_id = ${run} and usd > 0`;
  assert.equal(n, 0);
  const [row] = await sql`select r.status, r.error, r.model, e.script from runs r left join episodes e on e.id = r.episode_id where r.id = ${run}`;
  assert.equal(row.status, "done", row.error);
  assert.ok(freeModels.includes(row.model), row.model);
  assert.match(row.script, /Bees dance/);
});

test("when no free model answers, it goes back in line and nothing paid is tried", async () => {
  const { sql, run, make } = await ask();
  const net = network(() => 503);
  try { await make(); } finally { net.restore(); }
  const { freeModels } = await m.getMembershipConfig();
  assert.ok(net.models.length > 0);
  assert.deepEqual(net.models.filter((id) => !freeModels.includes(id)), []);
  const [row] = await sql`select status, next_attempt_at, error from runs where id = ${run}`;
  assert.equal(row.status, "queued", row.error);
  assert.ok(row.next_attempt_at);
});
