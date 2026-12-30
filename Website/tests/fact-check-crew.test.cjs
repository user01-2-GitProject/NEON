const { test, beforeEach } = require("node:test");
const { wakeAll } = require("../lib/free-models.ts");
beforeEach(wakeAll);
const assert = require("node:assert/strict");

const load = () => import("../lib/council-runner.ts");
const models = { quickdraw: "q-model", scholar: "s-model", lead: "l-model" };

// Fake OpenRouter: answers per model, records calls.
function fakeFetch(answers) {
  const calls = [];
  const fn = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    const a = answers[body.model];
    const content = typeof a === "function" ? a(body) : a;
    if (content === undefined) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) };
  };
  fn.calls = calls;
  return fn;
}

const wrong = JSON.stringify({ notes: [{ kind: "wrong", message: "Year is 1998 not 1999", excerpt: "in 1999" }] });
const clean = JSON.stringify({ notes: [] });
const ALL_CLEAN = Object.fromEntries(require("../lib/free-models.ts").FREE_MODELS.map((m) => [m, clean]));

test("clean checkers pass without calling the Lead", async () => {
  const { runCrew } = await load();
  const f = fakeFetch({ "q-model": clean, "s-model": clean });
  const s = await runCrew({
    script: "s".repeat(10_000) + "last claim",
    briefing: "b".repeat(10_000) + "last source",
    apiKey: "k", fetchImpl: f, models,
  });
  assert.match(f.calls[0].messages[1].content, /last claim/);
  assert.match(f.calls[0].messages[1].content, /last source/);
  assert.equal(s.verdict, "pass");
  assert.equal(f.calls.length, 2);
});

test("an upheld flag fails the script", async () => {
  const { runCrew } = await load();
  const f = fakeFetch({ "q-model": wrong, "s-model": clean, "l-model": '{"decisions":[{"id":0,"uphold":true}]}' });
  const s = await runCrew({ script: "s", briefing: "b", apiKey: "k", fetchImpl: f, models });
  assert.equal(s.verdict, "fail");
  assert.equal(s.upheld.length, 1);
});

test("a dismissal passes only if the flagger agrees", async () => {
  const { runCrew } = await load();
  const lead = '{"decisions":[{"id":0,"uphold":false,"reason":"Source says 1999"}]}';
  const agree = fakeFetch({ "q-model": (b) => (b.max_tokens === 100 ? '{"agrees":true}' : wrong), "s-model": clean, "l-model": lead });
  assert.equal((await runCrew({ script: "s", briefing: "b", apiKey: "k", fetchImpl: agree, models })).verdict, "pass");
  const dispute = fakeFetch({ "q-model": (b) => (b.max_tokens === 100 ? "not sure" : wrong), "s-model": clean, "l-model": lead });
  assert.equal((await runCrew({ script: "s", briefing: "b", apiKey: "k", fetchImpl: dispute, models })).verdict, "fail");
});

test("a disputed unsupported flag passes only when the Lead traces it to a link in the sources", async () => {
  const { runCrew } = await load();
  const unsupported = JSON.stringify({ notes: [{ kind: "unsupported", message: "No source for the vote count", excerpt: "82 to 14" }] });
  const run = (lead, flagKind = unsupported) => runCrew({
    script: "s", briefing: "Senators voted 82-14 https://example.com/vote", apiKey: "k", models,
    fetchImpl: fakeFetch({ "q-model": (b) => (b.max_tokens === 100 ? '{"agrees":false}' : flagKind), "s-model": clean, "l-model": lead }),
  });
  const traced = '{"decisions":[{"id":0,"uphold":false,"reason":"Source says 82-14","source":"https://example.com/vote"}]}';
  const s = await run(traced);
  assert.equal(s.verdict, "pass");
  assert.equal(s.dismissed[0].source, "https://example.com/vote");
  assert.equal((await run('{"decisions":[{"id":0,"uphold":false,"reason":"Source says 82-14"}]}')).verdict, "fail", "no link");
  assert.equal((await run('{"decisions":[{"id":0,"uphold":false,"reason":"x","source":"https://made-up.example/"}]}')).verdict, "fail", "link not in the sources");
  assert.equal((await run(traced, wrong)).verdict, "fail", "a disputed wrong fact still fails");
  const strict = await runCrew({
    script: "s", briefing: "Senators voted 82-14 https://example.com/vote", apiKey: "k", models, strict: true,
    fetchImpl: fakeFetch({ "q-model": (b) => (b.max_tokens === 100 ? '{"agrees":false}' : unsupported), "s-model": clean, "l-model": traced }),
  });
  assert.equal(strict.verdict, "fail", "strict mode fails any disputed flag");
});

test("every flag the Lead dismisses gets reviewed, however many there are", async () => {
  const { runCrew } = await load();
  const agreeAll = JSON.stringify({ answers: Array.from({ length: 8 }, (_, id) => ({ id, agrees: true })) });
  const many = (who) => JSON.stringify({ notes: Array.from({ length: 8 }, (_, i) => ({ kind: "unsupported", message: `${who} claim ${i}`, excerpt: `${who} ${i}` })) });
  const lead = JSON.stringify({ decisions: Array.from({ length: 16 }, (_, id) => ({ id, uphold: false, reason: "The source says exactly this." })) });
  const f = fakeFetch({
    "q-model": (b) => (/You raised these/.test(b.messages[0].content) ? agreeAll : many("q")),
    "s-model": (b) => (/You raised these/.test(b.messages[0].content) ? agreeAll : many("s")),
    "l-model": lead,
  });
  const s = await runCrew({ script: "s", briefing: "b", apiKey: "k", fetchImpl: f, models });
  assert.equal(f.calls.length, 5, "two checkers, the Lead, and one question back to each checker");
  assert.equal(s.dismissed.length, 16);
  assert.equal(s.upheld.length, 0);
  assert.equal(s.verdict, "pass");
});

test("a flag its checker doesn't answer for stands", async () => {
  const { parseRebuttals } = await load();
  assert.deepEqual(parseRebuttals('{"answers":[{"id":0,"agrees":true},{"id":2,"agrees":"yes"}]}', 3), [true, false, false]);
  assert.deepEqual(parseRebuttals('{"answers":[{"id":0,"agrees":true},{"id":0,"agrees":false}]}', 1), [false]);
  assert.deepEqual(parseRebuttals('{"agrees":true}', 2), [false, false]);
});

test("Lite tells the Lead that silent web evidence isn't a reason to uphold; Strict doesn't", async () => {
  const { leadPrompts } = await load();
  assert.match(leadPrompts("t", [], "s", "b").system, /not a reason to uphold/);
  assert.doesNotMatch(leadPrompts("t", [], "s", "b", true).system, /not a reason to uphold/);
});

test("a flag the Lead skips or dismisses without a reason stays upheld", async () => {
  const { parseLeadDecisions } = await load();
  const { decisions } = parseLeadDecisions('{"decisions":[{"id":0,"uphold":false},{"id":9,"uphold":false,"reason":"x"}]}', 2);
  assert.equal(decisions.get(0).uphold, true);
  assert.equal(decisions.has(9), false);
});

test("a checker that fails throws instead of passing", async () => {
  const { runCrew } = await load();
  const f = fakeFetch({ "q-model": clean });
  await assert.rejects(runCrew({ script: "s", briefing: "b", apiKey: "k", fetchImpl: f, models }));
});

test("runCrewForEpisode holds a draft on failure and publishes on pass", async () => {
  const { runCrewForEpisode } = await load();
  const ep = { episode_id: "e1", show_id: "s1", title: "T", script: "words", status: "draft", audio_url: "/a.mp3",
    fact_check_council: true, run_id: "r1", fact_check: null, briefing_snapshot: "b", briefing_docs: null };
  const writes = [];
  const sql = async (strings, ...values) => {
    const q = strings.join("?");
    if (q.includes("from episodes e")) return [ep];
    if (!q.includes("llm_calls") && !q.includes("heartbeat_at")) writes.push(q);
    return q.includes("returning id") ? [{ id: "e1" }] : [];
  };
  const bad = await runCrewForEpisode(sql, "e1", "u1", { apiKey: "k", independentLookup: false, fetchImpl: fakeFetch({}) });
  assert.equal(bad.ok, false);
  assert.equal(writes.length, 0);
  wakeAll();
  const good = await runCrewForEpisode(sql, "e1", "u1", { apiKey: "k", independentLookup: false, fetchImpl: fakeFetch(ALL_CLEAN) });
  assert.equal(good.ok, true);
  assert.equal(good.published, true);
  const none = await runCrewForEpisode(sql, "e1", "u1", { apiKey: null });
  assert.equal(none.reason, "no-key");
});

test("the Datekeeper fails a wrong-day script even when the models miss it", async () => {
  const { runCrew } = await load();
  const { airDateIn } = await import("../lib/date-check.ts");
  const airDate = airDateIn("America/New_York", new Date("2026-12-05T17:00:00Z"));
  const f = fakeFetch({ "q-model": clean, "s-model": clean });
  const trace = { datekeeper: [], members: [], rebuttals: [] };
  const s = await runCrew({ script: "Happy Monday!", briefing: "b", apiKey: "k", fetchImpl: f, models, airDate, trace });
  assert.equal(s.verdict, "fail");
  assert.equal(trace.datekeeper.length, 1);
  assert.ok(f.calls[0].messages[1].content.includes("Saturday, December 5, 2026"), "checkers are told the date");
  assert.equal(f.calls.length, 2, "date flags skip the Lead");
});

test("malformed checker notes cannot clear a draft", async () => {
  const { runCrew } = await load();
  for (const content of ["I don't know", '{"notes":[{"kind":"unknown"}]}']) {
    const f = fakeFetch({ "q-model": content, "s-model": clean });
    await assert.rejects(runCrew({ script: "s", briefing: "b", apiKey: "k", fetchImpl: f, models }), /Checker returned/);
  }
});

test("the D1 crew checks the scheduled date and frozen sources, and respects a stale-news hold", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { toQuery } = await import("../lib/db.ts");
  const { runCrewForEpisode } = await load();
  const db = createSqliteClient(":memory:");
  const sql = (strings, ...values) => db.all(toQuery(strings, values));
  await sql`insert into users (id, email) values ('u1', 'news@example.test')`;
  await sql`insert into shows (id, user_id, title, timezone, fact_check_council)
    values ('s1', 'u1', '5W News', 'America/New_York', 1)`;
  await sql`insert into episodes (id, show_id, title, script, audio_url, scheduled_for)
    values ('e1', 's1', 'News', 'Happy Friday!', '/audio', '2026-12-11T13:00:00Z')`;
  await sql`insert into runs (id, show_id, episode_id, started_at, briefing_snapshot, error)
    values ('r1', 's1', 'e1', '2026-12-10T13:00:00Z', 'Frozen source', 'Held as a draft: no current facts')`;
  const f = fakeFetch(ALL_CLEAN);
  const config = { apiKey: "k", fetchImpl: f, independentLookup: false };
  assert.equal((await runCrewForEpisode(sql, "e1", "other", config)).reason, "not-found");
  const held = await runCrewForEpisode(sql, "e1", "u1", config);
  assert.equal(held.ok, true);
  assert.equal(held.fact_check.council.verdict, "pass");
  assert.equal(held.published, false);
  assert.match(f.calls[0].messages[1].content, /Friday, December 11, 2026/);
  assert.match(f.calls[0].messages[1].content, /Frozen source/);
  await sql`update runs set error = null where id = 'r1'`;
  assert.equal((await runCrewForEpisode(sql, "e1", "u1", config)).published, true);
});

test("the crew looks up independent evidence without copying the supplied briefing into the lookup", async () => {
  const { runCrew } = await load();
  const calls = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    const message = body.plugins
      ? { content: "The archive confirms the date.", annotations: [
          { type: "url_citation", url_citation: { url: "https://www.archives.gov/example", title: "Record" } },
        ] }
      : { content: clean };
    return { ok: true, json: async () => ({ choices: [{ message }] }) };
  };
  const submission = await runCrew({
    script: "The event took place in 1998.",
    briefing: "Provided material",
    independentLookup: true,
    apiKey: "k", fetchImpl, models,
  });
  assert.equal(submission.verdict, "pass");
  assert.equal(calls[0].messages[1].content, "The event took place in 1998.");
  assert.match(calls[0].messages[0].content, /ONLY claims that a result contradicts/);
  // The web check sits after the source material, not inside it.
  assert.match(calls[1].messages[1].content, /Provided material\n---[\s\S]*WEB CHECK[\s\S]*The archive confirms/);
  assert.match(calls[2].messages[1].content, /archives\.gov/);
  assert.equal(submission.added_sources[0].url, "https://www.archives.gov/example");

  await assert.rejects(runCrew({
    script: "The event took place in 1998.", briefing: "", independentLookup: true,
    apiKey: "k", fetchImpl: fakeFetch({ "s-model": clean }), models,
  }), /no cited evidence/);
});

test("Strict shows and scripts with no sources still get every claim verified", async () => {
  const { runCrew } = await load();
  for (const opts of [{ strict: true, briefing: "b" }, { briefing: "" }]) {
    const calls = [];
    const fetchImpl = async (_url, init) => {
      const body = JSON.parse(init.body);
      calls.push(body);
      return { ok: true, json: async () => ({ choices: [{ message: body.plugins
        ? { content: "Verified.", annotations: [{ type: "url_citation", url_citation: { url: "https://apnews.com/x", title: "AP" } }] }
        : { content: clean } }] }) };
    };
    await runCrew({ script: "s", independentLookup: true, apiKey: "k", fetchImpl, models, ...opts });
    assert.match(calls[0].messages[0].content, /Independently verify/);
    assert.match(calls[1].messages[1].content, /INDEPENDENT WEB EVIDENCE/);
  }
});

test("a web check that finds no contradictions needs no links; any other answer without links holds the episode", async () => {
  const { runCrew } = await load();
  const run = (content) => runCrew({
    script: "s", briefing: "b", independentLookup: true, apiKey: "k", models,
    fetchImpl: async (_url, init) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.parse(init.body).plugins ? content : clean } }] }) }),
  });
  assert.equal((await run("No contradictions found.")).verdict, "pass");
  await assert.rejects(run("The vote was 51 to 49."), /no cited evidence/);
});

test("manual fact-check uses the signed-in email to resolve the show owner's ID", async () => {
  const ts = require("typescript");
  const { readFileSync } = require("node:fs");
  const { currentCaller } = await import("../lib/current-user.ts");
  const session = { user: { email: "owner@example.test" } };
  const sql = async (_query, email) => {
    if (/select id from runs/.test(_query.join("?"))) return [];
    assert.equal(email, "owner@example.test");
    return [{ user_id: "owner-id", email, role: "owner", owner_approved: true }];
  };
  let called = false;
  const modules = {
    "next/server": require("next/server"),
    "@/auth": { auth: async () => session },
    "@/lib/current-user": { currentCaller },
    "@/lib/db": { sql },
    "@/lib/start-audio": { startAudio: async () => false },
    "@/lib/council-runner": {
      runCrewForEpisode: async (db, id, owner) => {
        called = true;
        assert.equal(db, sql);
        assert.equal(id, "ep");
        assert.equal(owner, "owner-id");
        return { ok: true, published: false };
      },
    },
  };
  const code = ts.transpileModule(readFileSync("app/api/episodes/[id]/fact-check/run/route.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)((name) => modules[name], exports);
  const response = await exports.POST(new Request("https://neon.test"), { params: Promise.resolve({ id: "ep" }) });
  assert.equal(response.status, 200);
  assert.equal(called, true);
});

test("Lite checkers accept a claim the episode's sources state; Strict checkers still want outside proof", async () => {
  const { runCrew } = await load();
  const system = async (strict) => {
    const f = fakeFetch({ "q-model": clean, "s-model": clean });
    await runCrew({ script: "s", briefing: "b", apiKey: "k", fetchImpl: f, models, strict });
    return f.calls.map((c) => c.messages[0].content);
  };
  for (const s of await system(false)) {
    assert.match(s, /stated in the source material with a link.*is supported/);
    assert.match(s, /evidence contradicts/);
    assert.doesNotMatch(s, /even if the supplied briefing repeats it/);
  }
  for (const s of await system(true)) assert.match(s, /even if the supplied briefing repeats it/);
});

test("the Lead has room to answer sixteen flags", async () => {
  const { runCrew } = await load();
  const f = fakeFetch({ "q-model": wrong, "s-model": clean, "l-model": '{"decisions":[{"id":0,"uphold":true}]}' });
  await runCrew({ script: "s", briefing: "b", apiKey: "k", fetchImpl: f, models });
  assert.ok(f.calls.find((c) => c.model === "l-model").max_tokens >= 8000);
});

test("an episode that needs sources and has none fails even when both checkers are clean", async () => {
  const { runCrew } = await load();
  const run = (extra) => runCrew({ script: "s", briefing: " ", apiKey: "k", fetchImpl: fakeFetch({ "q-model": clean, "s-model": clean }), models, ...extra });
  const s = await run({ needsSources: true });
  assert.equal(s.verdict, "fail");
  assert.match(s.upheld[0].message, /no sources/i);
  assert.equal((await run({})).verdict, "pass", "other shows are unchanged");
  assert.equal((await run({ needsSources: true, briefing: "b" })).verdict, "pass");
});
