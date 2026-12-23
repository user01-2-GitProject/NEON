const { test } = require("node:test");
const assert = require("node:assert/strict");

async function setup({ council = 1, genres = "[]", narration = "auto" } = {}) {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { toQuery } = await import("../lib/db.ts");
  const db = createSqliteClient(":memory:");
  const sql = (strings, ...values) => db.all(toQuery(strings, values));
  await sql`insert into shows (id, title, fact_check_council, genres, narration_mode) values ('s1', 'Show', ${council}, ${genres}, ${narration})`;
  await sql`insert into episodes (id, show_id, title, script) values ('e1', 's1', 'Ep', 'Words')`;
  await sql`insert into runs (id, show_id, episode_id, status, finished_at) values ('r1', 's1', 'e1', 'done', strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
  const check = (verdict, score) => sql`update runs set fact_check = ${JSON.stringify({ notes: [], council: { verdict }, grade: { score } })}`;
  return { sql, check };
}

test("a script is read aloud only after its checks pass", async () => {
  const { scriptReview } = await import("../lib/script-review.ts");
  const { sql, check } = await setup();
  assert.equal(await scriptReview("r1", sql), "pending", "the council hasn't answered");
  await sql`update runs set finished_at = '2026-01-01T00:00:00.000Z'`;
  assert.equal(await scriptReview("r1", sql), "held", "a council that never answers is not a pass");
  await check("fail", "D");
  assert.equal(await scriptReview("r1", sql), "held");
  await check("pass", "B");
  assert.equal(await scriptReview("r1", sql), "passed");
  await sql`update runs set error = 'Held as a draft: the script still gives the wrong date.'`;
  assert.equal(await scriptReview("r1", sql), "held");
  assert.equal(await scriptReview("missing", sql), "held");
});

test("news needs an A before it is read aloud; a show without the council isn't held", async () => {
  const { scriptReview } = await import("../lib/script-review.ts");
  const news = await setup({ genres: '["news"]' });
  await news.check("pass", "B");
  assert.equal(await scriptReview("r1", news.sql), "held");
  await news.check("pass", "A");
  assert.equal(await scriptReview("r1", news.sql), "passed");
  const plain = await setup({ council: 0 });
  assert.equal(await scriptReview("r1", plain.sql), "passed");
});

test("a pass from before a rewrite doesn't cover the newer script", async () => {
  const { scriptReview } = await import("../lib/script-review.ts");
  const { sql, check } = await setup();
  await check("pass", "A");
  assert.equal(await scriptReview("r1", sql), "passed");
  await sql`insert into runs (id, show_id, episode_id, status, started_at) values ('r2', 's1', 'e1', 'running', '2999-01-01T00:00:00.000Z')`;
  assert.equal(await scriptReview("r1", sql), "held");
});

test("startAudio starts one recording for a passed script and nothing otherwise", async () => {
  const ts = require("typescript");
  const { readFileSync } = require("node:fs");
  const review = await import("../lib/script-review.ts");
  const load = (file, modules) => {
    const code = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const exports = {};
    new Function("require", "exports", code)((name) => modules[name], exports);
    return exports;
  };
  const start = async (opts, prepare = async () => {}) => {
    const { sql, check } = await setup(opts);
    await prepare({ sql, check });
    const jobs = [];
    const render = load("lib/clone-render.ts", {
      "@/lib/db": { sql },
      "@/lib/jobs": { enqueueJob: async (job) => void jobs.push(job) },
      "@/lib/script-review": review,
      "@/lib/voice-clones": {},
      "@/sentry.server.config": {},
    });
    const { startAudio } = load("lib/start-audio.ts", { "@/lib/db": { sql }, "@/lib/clone-render": render });
    await startAudio("e1", "r1");
    await startAudio("e1", "r1");
    return jobs.map(({ kind, episodeId, runId }) => [kind, episodeId, runId]);
  };
  const passed = ({ check }) => check("pass", "A");
  assert.deepEqual(await start({}, passed), [["audio", "e1", "r1"]]);
  assert.deepEqual(await start({}, ({ check }) => check("fail", "D")), []);
  assert.deepEqual(await start({ narration: "external" }, passed), [], "the owner records this show");
  assert.deepEqual(await start({}, async (t) => { await passed(t); await t.sql`update episodes set audio_url = '/a'`; }), [], "already has audio");
});
