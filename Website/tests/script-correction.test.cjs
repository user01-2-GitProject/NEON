const { test } = require("node:test");
const assert = require("node:assert/strict");

const SCRIPT = "Good morning. Reed discussed a pressure campaign on Cuba. The vote was 56 to 42.";
const FIXED = "Good morning. Reed warned against invading Cuba. The vote was 56 to 42.";
const clean = JSON.stringify({ notes: [] });
const flagged = JSON.stringify({ notes: [{ kind: "wrong", message: "Reed warned against an invasion", excerpt: "a pressure campaign on Cuba" }] });
const edit = (find, replace) => JSON.stringify({ edits: [{ find, replace }] });

// A council that flags the Reed sentence for as long as it's in the script.
async function setup({ genres = '["news"]', edits, agrees = true, onEdit = async () => {} } = {}) {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { toQuery } = await import("../lib/db.ts");
  const { runCrewForEpisode } = await import("../lib/council-runner.ts");
  const db = createSqliteClient(":memory:");
  const sql = (strings, ...values) => db.all(toQuery(strings, values));
  await sql`insert into users (id, email) values ('u1', 'a@example.test')`;
  await sql`insert into shows (id, user_id, title, timezone, fact_check_council, genres) values ('s1', 'u1', 'Show', 'America/New_York', 1, ${genres})`;
  await sql`insert into episodes (id, show_id, title, script, show_notes) values ('e1', 's1', 'Ep', ${SCRIPT}, 'Reed discussed a pressure campaign on Cuba.')`;
  await sql`insert into runs (id, show_id, episode_id, started_at, briefing_snapshot) values ('r1', 's1', 'e1', '2026-12-22T13:00:00Z', 'Reed warned against invading Cuba.')`;
  const calls = { edit: [], check: 0 };
  const fetchImpl = async (_url, init) => {
    const [{ content: system }, { content: user }] = JSON.parse(init.body).messages;
    const reply = (content) => Response.json({ choices: [{ message: { content } }] });
    if (/correct a podcast script/i.test(system)) { calls.edit.push(user); await onEdit(sql); return reply(edits); }
    if (/You raised a fact-check flag/.test(system)) return reply(JSON.stringify({ agrees }));
    if (/"decisions"/.test(system)) return reply(JSON.stringify({ decisions: [{ flag: 1, uphold: agrees, reason: "r" }] }));
    calls.check++;
    return reply(/pressure campaign on Cuba/.test(user.split("SOURCE MATERIAL")[0]) ? flagged : clean);
  };
  const run = (deps = {}) => runCrewForEpisode(sql, "e1", null, { apiKey: "k", independentLookup: false, correct: true, fetchImpl, ...deps });
  const episode = async () => (await sql`select script, show_notes from episodes`)[0];
  return { sql, run, episode, calls };
}

test("a flagged sentence is corrected from the sources, and the whole script is checked again", async () => {
  const t = await setup({ edits: edit("Reed discussed a pressure campaign on Cuba.", "Reed warned against invading Cuba.") });
  const out = await t.run();
  assert.equal(out.fact_check.verdict, "pass");
  assert.equal(out.fact_check.grade.score, "A");
  assert.deepEqual(await t.episode(), { script: FIXED, show_notes: "Reed warned against invading Cuba." });
  assert.deepEqual(out.fact_check.corrected, [{ find: "Reed discussed a pressure campaign on Cuba.", replace: "Reed warned against invading Cuba." }]);
  assert.match(t.calls.edit[0], /Reed warned against an invasion/);
  assert.match(t.calls.edit[0], /Reed warned against invading Cuba/);
  const { scriptReview } = await import("../lib/script-review.ts");
  assert.equal(await scriptReview("r1", t.sql), "passed");
});

test("there is one correction at most, and a script that still fails is held", async () => {
  const t = await setup({ edits: edit("Good morning.", "Good day.") });
  const out = await t.run();
  assert.equal(out.fact_check.verdict, "fail");
  assert.equal(t.calls.edit.length, 1);
  assert.equal(t.calls.check, 4, "two checkers, twice");
});

test("an unusable correction leaves the script and the failed check as they were", async () => {
  for (const edits of ["sorry", edit("not in the script", "x"), edit("the", "a"), JSON.stringify({ edits: [] })]) {
    const t = await setup({ edits });
    const out = await t.run();
    assert.equal(out.fact_check.verdict, "fail");
    assert.equal((await t.episode()).script, SCRIPT);
    assert.equal(t.calls.check, 2);
  }
});

test("a script the owner changed meanwhile is not overwritten", async () => {
  const t = await setup({
    edits: edit("Reed discussed a pressure campaign on Cuba.", "Reed warned against invading Cuba."),
    onEdit: (sql) => sql`update episodes set script = 'Mine now.'`,
  });
  const out = await t.run();
  assert.equal(out.fact_check.verdict, "fail");
  assert.equal((await t.episode()).script, "Mine now.");
});

test("a check someone presses, or an episode with audio, is never rewritten", async () => {
  const pressed = await setup({ edits: edit("Good morning.", "x") });
  await pressed.run({ correct: false });
  assert.equal(pressed.calls.edit.length, 0);
  const recorded = await setup({ edits: edit("Good morning.", "x") });
  await recorded.sql`update episodes set audio_url = '/audio'`;
  await recorded.run();
  assert.equal(recorded.calls.edit.length, 0);
});
