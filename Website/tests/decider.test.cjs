const { test } = require("node:test");
const assert = require("node:assert/strict");

const PPLX = "perplexity/pplx-decider-v1.3:free";
const NEMO = "nvidia/nemotron-3.5-decision-8b:free";
const clean = JSON.stringify({ notes: [] });

/** A Decisions API reply. `grade` is probabilities for F, D, C, B, A. */
const answer = (facts, publish, grade, extra = {}) => ({
  id: "gen-dec-1", model: PPLX, provider: "Perplexity",
  answers: {
    facts_ok: { type: "noul", noul: facts },
    publish_ok: { type: "noul", noul: publish },
    grade: { type: "score", score: 3.9, probabilities: Object.fromEntries(grade.map((p, i) => [String(i), p])) },
  },
  usage: { input_tokens: 10, output_tokens: 3, cost: 0 }, ...extra,
});
const SURE = answer(0.99, 0.98, [0, 0, 0, 0.01, 0.99]);

/** Fake OpenRouter: decisions replies by model, clean council checkers at 2 cents a call. */
function fakeOpenRouter(decisions) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    if (url.endsWith("/decisions")) {
      const reply = decisions[body.model];
      return reply ? Response.json(reply) : new Response("busy", { status: 503 });
    }
    return Response.json({ choices: [{ message: { content: clean } }], usage: { cost: 0.02 } });
  };
  return { fetchImpl, calls, council: () => calls.filter((c) => c.url.endsWith("/chat/completions")).length };
}

async function setup({ genres = "[]", strict = 0, script = "The bridge opened.", briefing = "The bridge opened. https://example.com/b" } = {}) {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { toQuery } = await import("../lib/db.ts");
  const { runCrewForEpisode } = await import("../lib/council-runner.ts");
  const db = createSqliteClient(":memory:");
  const sql = (strings, ...values) => db.all(toQuery(strings, values));
  await sql`insert into users (id, email) values ('u1', 'a@example.test')`;
  await sql`insert into shows (id, user_id, title, timezone, fact_check_council, fact_check_strict, genres)
    values ('s1', 'u1', 'Show', 'America/New_York', 1, ${strict}, ${genres})`;
  await sql`insert into episodes (id, show_id, title, script, show_notes, audio_url) values ('e1', 's1', 'Ep', ${script}, 'Notes', '/audio')`;
  await sql`insert into runs (id, show_id, episode_id, started_at, briefing_snapshot) values ('r1', 's1', 'e1', '2026-12-05T13:00:00Z', ${briefing})`;
  const run = (fetchImpl, deps = {}) => runCrewForEpisode(sql, "e1", null, { apiKey: "k", independentLookup: false, decider: true, fetchImpl, ...deps });
  const state = async () => (await sql`select e.status, e.corrections, e.show_notes, r.fact_check from episodes e join runs r on r.episode_id = e.id`)[0];
  return { sql, run, state };
}

test("the gate sends typed questions to the Decisions API, not a chat request", async () => {
  const { askDecider } = await import("../lib/decider.ts");
  const or = fakeOpenRouter({ [PPLX]: SURE });
  const got = await askDecider({ script: "S", briefing: "B", airDate: "Saturday, December 5, 2026", apiKey: "k", fetchImpl: or.fetchImpl });
  assert.equal(or.calls[0].url, "https://openrouter.ai/api/v1/decisions");
  const { body } = or.calls[0];
  assert.equal(body.model, PPLX);
  assert.equal(body.messages, undefined);
  assert.equal(body.state.script, "S");
  assert.equal(body.state.source_material, "B");
  assert.deepEqual(Object.values(body.questions).map((q) => q.type), ["noul", "noul", "score"]);
  assert.equal(body.questions.grade.criteria.length, 5);
  assert.equal(got.model, PPLX);
  assert.equal(got.facts, 0.99);
  assert.deepEqual(got.grades, [0, 0, 0, 0.01, 0.99]);
});

test("a failed, refused, cut-off or malformed answer moves to the backup model, then to no answer", async () => {
  const { askDecider } = await import("../lib/decider.ts");
  const ask = (d) => askDecider({ script: "S", briefing: "B", apiKey: "k", fetchImpl: fakeOpenRouter(d).fetchImpl });
  assert.equal((await ask({ [NEMO]: SURE })).model, NEMO);
  const refused = { ...SURE, answers: { ...SURE.answers, facts_ok: { type: "refusal" } } };
  assert.equal((await ask({ [PPLX]: refused, [NEMO]: SURE })).model, NEMO);
  assert.equal((await ask({ [PPLX]: { ...SURE, truncated: true }, [NEMO]: SURE })).model, NEMO);
  assert.equal(await ask({ [PPLX]: answer(1.7, 0.99, [0, 0, 0, 0, 1]) }), null, "a probability above 1 is not an answer");
  assert.equal(await ask({ [PPLX]: answer(0.99, 0.99, [0, 1]) }), null, "a missing grade level is not an answer");
  assert.equal(await ask({}), null);
});

test("only a sure pass on all three questions publishes; borderline and no answer go to the council", async () => {
  const { decide } = await import("../lib/decider.ts");
  const a = (facts, publish, grades) => ({ model: PPLX, facts, publish, grades });
  const B = { minGrade: "B" };
  assert.equal(decide(a(0.99, 0.99, [0, 0, 0, 0.5, 0.5]), B).decision, "publish");
  assert.equal(decide(a(0.99, 0.99, [0, 0, 0, 0.5, 0.5]), { minGrade: "A" }).decision, "council", "news needs an A");
  assert.equal(decide(a(0.9, 0.99, [0, 0, 0, 0, 1]), B).decision, "council");
  assert.equal(decide(a(0.99, 0.9, [0, 0, 0, 0, 1]), B).decision, "council");
  assert.equal(decide(a(0.99, 0.99, [0, 0, 0.2, 0, 0.8]), B).decision, "council");
  assert.equal(decide(a(0.02, 0.5, [1, 0, 0, 0, 0]), B).decision, "hold");
  assert.equal(decide(null, B).decision, "council");
  assert.equal(decide(a(0.99, 0.99, [0, 0, 0, 0, 1]), { ...B, council: "strict show" }).decision, "council");
  assert.equal(decide(a(0.01, 0.01, [1, 0, 0, 0, 0]), { ...B, council: "strict show" }).decision, "council");
});

test("a sure pass publishes without any council call and logs the probabilities", async () => {
  const { run, state } = await setup();
  const or = fakeOpenRouter({ [PPLX]: SURE });
  const out = await run(or.fetchImpl);
  assert.equal(out.published, true);
  assert.equal(or.council(), 0);
  const ep = await state();
  assert.equal(ep.status, "published");
  assert.equal(ep.fact_check.council.verdict, "pass");
  assert.equal(ep.fact_check.council.by, "decider");
  assert.equal(ep.fact_check.grade.score, "A");
  assert.equal(ep.fact_check.decider.decision, "publish");
  assert.equal(ep.fact_check.decider.facts, 0.99);
  assert.equal(ep.corrections, null);
  assert.equal(ep.show_notes, "Notes");
});

test("a borderline score runs the full council and keeps the decider's log", async () => {
  const { run, state } = await setup();
  const or = fakeOpenRouter({ [PPLX]: answer(0.7, 0.8, [0, 0, 0.2, 0.3, 0.5]) });
  await run(or.fetchImpl);
  assert.equal(or.council(), 2);
  const ep = await state();
  assert.equal(ep.fact_check.decider.decision, "council");
  assert.equal(ep.fact_check.decider.facts, 0.7);
  assert.equal(ep.fact_check.council.by, undefined);
});

test("a borderline score never publishes when the council can't finish", async () => {
  const { run, state } = await setup();
  const or = fakeOpenRouter({ [PPLX]: answer(0.7, 0.8, [0, 0, 0.2, 0.3, 0.5]) });
  const out = await run(async (url, init) => (url.endsWith("/decisions") ? or.fetchImpl(url, init) : new Response("", { status: 500 })));
  assert.equal(out.ok, false);
  const ep = await state();
  assert.equal(ep.status, "draft");
  assert.equal(ep.fact_check.decider.decision, "council", "logged even so");
});

test("a sure fail holds the draft without the council and shows listeners nothing", async () => {
  const { run, state } = await setup();
  const or = fakeOpenRouter({ [PPLX]: answer(0.01, 0.02, [0.9, 0.1, 0, 0, 0]) });
  const out = await run(or.fetchImpl);
  assert.equal(out.published, false);
  assert.equal(or.council(), 0);
  const ep = await state();
  assert.equal(ep.status, "draft");
  assert.equal(ep.fact_check.decider.decision, "hold");
  assert.equal(ep.fact_check.council, undefined);
  assert.equal(ep.corrections, null);
});

test("news needs a sure A; strict shows, wrong dates and missing sources always get the council", async () => {
  const goodB = answer(0.99, 0.99, [0, 0, 0, 0.6, 0.4]);
  for (const [name, opts, reply] of [
    ["news", { genres: '["news"]' }, goodB],
    ["strict", { strict: 1 }, SURE],
    ["wrong date", { script: "Happy Monday!" }, SURE],
    ["no sources", { briefing: "" }, answer(0.01, 0.01, [1, 0, 0, 0, 0])],
  ]) {
    const { run, state } = await setup(opts);
    const or = fakeOpenRouter({ [PPLX]: reply });
    await run(or.fetchImpl);
    assert.ok(or.council() >= 2, name);
    assert.equal((await state()).fact_check.decider.decision, "council", name);
  }
});

test("when both deciders are down the council still runs", async () => {
  const { run, state } = await setup();
  const or = fakeOpenRouter({});
  assert.equal((await run(or.fetchImpl)).published, true);
  assert.equal(or.council(), 2);
  assert.equal((await state()).fact_check.decider.model, null);
});

test("the owner's own fact-check button skips the gate", async () => {
  const { run } = await setup();
  const or = fakeOpenRouter({ [PPLX]: SURE });
  await run(or.fetchImpl, { decider: undefined });
  assert.equal(or.calls.filter((c) => c.url.endsWith("/decisions")).length, 0);
  assert.equal(or.council(), 2);
});

test("every AI call is logged on its run with job, model and dollars", async () => {
  const { sql, run } = await setup();
  await run(fakeOpenRouter({ [PPLX]: answer(0.7, 0.8, [0, 0, 0.2, 0.3, 0.5]) }).fetchImpl);
  const rows = await sql`select run_id, job, model, usd from llm_calls order by id`;
  assert.deepEqual(rows.map((r) => [r.run_id, r.job, r.usd]), [["r1", "decider", 0], ["r1", "council", 0.02], ["r1", "council", 0.02]]);
  assert.equal(rows[0].model, PPLX);
});

test("Make audio keeps a news episode a draft unless its pass is an A", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { sql, useDriver } = await import("../lib/db.ts");
  const { loadNarrateEpisode } = await import("../lib/narrate-episode.ts");
  useDriver(createSqliteClient(":memory:"));
  try {
    await sql`insert into shows (id, title, fact_check_council, genres) values ('s1', 'News', 1, '["news"]')`;
    await sql`insert into episodes (id, show_id, title, script) values ('e1', 's1', 'Ep', 'x')`;
    await sql`insert into runs (id, show_id, episode_id) values ('r1', 's1', 'e1')`;
    const holds = async (score) => {
      await sql`update runs set fact_check = ${JSON.stringify({ council: { verdict: "pass" }, grade: { score } })}`;
      return Boolean((await loadNarrateEpisode("e1")).hold_for_council);
    };
    assert.equal(await holds("B"), true);
    assert.equal(await holds("A"), false);
  } finally {
    useDriver(null);
  }
});

test("a news episode with no sources stays a draft however clean the council is", async () => {
  const { run, state } = await setup({ genres: '["news"]', briefing: "" });
  const out = await run(fakeOpenRouter({ [PPLX]: answer(0.03, 0.05, [1, 0, 0, 0, 0]) }).fetchImpl);
  assert.equal(out.published, false);
  const ep = await state();
  assert.equal(ep.status, "draft");
  assert.equal(ep.fact_check.decider.decision, "council");
  assert.equal(ep.fact_check.council.verdict, "fail");
});
