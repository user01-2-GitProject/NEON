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
    if (/fix how a podcast script reads aloud/.test(system)) { calls.edit.push(user); return reply(edits); }
    if (/You proofread a finished/.test(system)) { calls.qa = user; return reply(clean); }
    if (/You cut disputed lines/.test(system)) return reply(JSON.stringify({ cuts: [] }));
    if (/You raised a fact-check flag/.test(system)) return reply(JSON.stringify({ agrees }));
    if (/"decisions"/.test(system)) return reply(JSON.stringify({ decisions: [{ flag: 1, uphold: agrees, reason: "r" }] }));
    calls.check++;
    return reply(/pressure campaign on Cuba/.test(user.split("SOURCE MATERIAL")[0]) ? flagged : clean);
  };
  const run = (deps = {}) => runCrewForEpisode(sql, "e1", null, { apiKey: "k", independentLookup: false, correct: true, fetchImpl, ...deps });
  const episode = async () => (await sql`select script, show_notes from episodes`)[0];
  return { sql, run, episode, calls, fetchImpl };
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

// "Make these changes": the owner applies the saved notes to the script.
const REED = edit("Reed discussed a pressure campaign on Cuba.", "Reed warned against invading Cuba.");
const FAILED = JSON.stringify({
  notes: [], model: null, checked_at: "2026-12-22T13:00:00Z", verdict: "fail",
  grade: { score: "D" }, council: { verdict: "fail", voted: [], decided_at: "2026-12-22T13:00:00Z" },
  agent_notes: [{ persona: "scholar", kind: "wrong", message: "Reed warned against an invasion", excerpt: "a pressure campaign on Cuba" }],
});
async function pressFix({ status = "draft", audio = null, user = "u1", factCheck = FAILED, source = "fact-check", scriptQa = null, ...options } = {}) {
  const t = await setup({ edits: REED, ...options });
  await t.sql`update runs set fact_check = ${factCheck}, script_qa = ${scriptQa}`;
  if (options.briefing !== undefined) await t.sql`update runs set briefing_snapshot = ${options.briefing}`;
  await t.sql`update episodes set status = ${status}, audio_url = ${audio}`;
  const { applyFlaggedChanges } = await import("../lib/council-runner.ts");
  const out = await applyFlaggedChanges(t.sql, "e1", user, source, { apiKey: "k", fetchImpl: t.fetchImpl });
  const [row] = await t.sql`select script, show_notes, status, audio_url from episodes`;
  const [{ fact_check, script_qa }] = await t.sql`select fact_check, script_qa from runs`;
  return { ...t, out, row, fact_check, script_qa };
}

test("pressing the button applies the notes and drops the old verdict and draft audio", async () => {
  const { out, row, fact_check } = await pressFix({ audio: "/audio" });
  assert.equal(out.ok, true);
  assert.deepEqual(row, { script: FIXED, show_notes: "Reed warned against invading Cuba.", status: "draft", audio_url: null });
  assert.deepEqual(fact_check.corrected, out.changes);
  assert.equal(fact_check.agent_notes.length, 1);
  for (const old of ["verdict", "council", "grade"]) assert.equal(fact_check[old], undefined, old);
});

test("a published episode keeps its audio until the new recording is ready", async () => {
  const { out, row } = await pressFix({ status: "published", audio: "/audio" });
  assert.equal(out.needsRecording, false);
  assert.equal(out.waitingForReview, true);
  assert.deepEqual([row.script, row.status, row.audio_url], [FIXED, "published", "/audio"]);
});

test("the button changes nothing without a usable edit, notes, or ownership, or after a newer edit", async () => {
  for (const [options, reason, script] of [
    [{ edits: JSON.stringify({ edits: [] }) }, "no-change", SCRIPT],
    [{ edits: "sorry" }, "failed", SCRIPT],
    [{ factCheck: JSON.stringify({ notes: [], model: null, checked_at: "x" }) }, "no-notes", SCRIPT],
    [{ user: "someone-else" }, "not-found", SCRIPT],
    [{ onEdit: (sql) => sql`update episodes set script = 'Mine now.'` }, "changed", "Mine now."],
  ]) {
    const { out, row } = await pressFix({ audio: "/audio", ...options });
    assert.equal(out.reason, reason);
    assert.deepEqual([row.script, row.audio_url], [script, "/audio"]);
  }
});

const QA = JSON.stringify({ model: null, checked_at: "x", notes: [{ kind: "number", message: "Read as spoken words", excerpt: "56 to 42" }] });
const SPOKEN = { source: "qa", scriptQa: QA, edits: edit("56 to 42", "fifty-six to forty-two") };

test("fixing QA notes changes the wording, checks again and keeps the fact-check verdict", async () => {
  const { out, row, fact_check, script_qa, calls } = await pressFix({ ...SPOKEN, audio: "/audio" });
  assert.equal(out.ok, true);
  assert.equal(row.script, SCRIPT.replace("56 to 42", "fifty-six to forty-two"));
  assert.equal(row.audio_url, null);
  assert.match(calls.edit[0], /Read as spoken words/);
  assert.match(calls.qa, /fifty-six to forty-two/);
  assert.deepEqual([script_qa.notes, script_qa.corrected], [[], out.changes]);
  assert.equal(fact_check.verdict, "fail");
});

test("QA notes need no sources, and without notes nothing happens", async () => {
  const noSources = await pressFix({ ...SPOKEN, briefing: "" });
  assert.equal(noSources.out.ok, true);
  const none = await pressFix({ ...SPOKEN, scriptQa: null });
  assert.equal(none.out.reason, "no-notes");
  assert.equal(none.row.script, SCRIPT);
});

test("Rockefeller is asked first, and their edits are applied without any paid AI", async () => {
  const { requestFix, openFixRequests, answerFixRequest } = await import("../lib/council-runner.ts");
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => assert.fail("no paid AI");
  try {
    for (const [source, edits, script] of [["qa", SPOKEN.edits, SCRIPT.replace("56 to 42", "fifty-six to forty-two")], ["fact-check", REED, FIXED]]) {
      const t = await setup();
      await t.sql`update runs set fact_check = ${FAILED}, script_qa = ${QA}`;
      const answer = (e) => answerFixRequest(t.sql, "e1", JSON.parse(e));
      const script_ = async () => (await t.episode()).script;

      assert.equal((await answer(edits)).reason, "no-request");
      assert.equal((await requestFix(t.sql, "e1", "someone-else", source)).reason, "not-found");
      assert.equal((await requestFix(t.sql, "e1", "u1", source)).ok, true);
      assert.equal((await requestFix(t.sql, "e1", "u1", source === "qa" ? "fact-check" : "qa")).reason, "busy");
      assert.equal(await script_(), SCRIPT);

      const [open] = await openFixRequests(t.sql);
      assert.deepEqual([open.episode_id, open.notes], ["e1", source]);
      assert.match(open.instructions, /Return ONLY JSON/);
      assert.match(open.material, /The vote was 56 to 42/);

      assert.equal((await answer(edit("not in the script", "x"))).reason, "no-change");
      assert.equal((await openFixRequests(t.sql)).length, 1);
      assert.equal((await answer(edits)).ok, true);
      assert.equal(await script_(), script);
      assert.deepEqual(await openFixRequests(t.sql), []);
      assert.equal((await answer(edits)).reason, "no-request");
    }
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a public correction needs a fresh A bound to its exact script, not the old grade", async () => {
  const { createHash } = require("node:crypto");
  const t = await pressFix({ status: "published", audio: "/audio" });
  let [pending] = await t.sql`select pending_correction, approved_correction, audio_url from episodes`;
  assert.ok(pending.pending_correction);
  assert.equal(pending.approved_correction, null);
  assert.equal(pending.audio_url, "/audio");
  // A full fresh check, not the original D or an owner's grade override.
  const out = await t.run();
  assert.equal(out.fact_check.grade.score, "A");
  [pending] = await t.sql`select pending_correction, approved_correction, audio_url from episodes`;
  assert.equal(pending.approved_correction, createHash("sha256").update(FIXED).digest("hex"));
  assert.equal(pending.audio_url, "/audio");
  const failed = await pressFix({ status: "published", audio: "/audio", edits: edit("Good morning.", "Good day.") });
  const result = await failed.run();
  assert.equal(result.fact_check.verdict, "fail");
  const [held] = await failed.sql`select pending_correction, approved_correction, audio_url from episodes`;
  assert.ok(held.pending_correction);
  assert.equal(held.approved_correction, null);
  assert.equal(held.audio_url, "/audio");
});

test("a long script that is still wrong gets a second correction before its slot is lost", async () => {
  const t = await setup({ edits: edit("Good morning.", "Good day.") });
  const long = `${SCRIPT} ${"The senate met again. ".repeat(500)}`;
  await t.sql`update episodes set script = ${long}`;
  let round = 0;
  const fetchImpl = async (url, init) => {
    if (!/correct a podcast script/i.test(JSON.parse(init.body).messages[0].content)) return t.fetchImpl(url, init);
    return Response.json({ choices: [{ message: { content: round++ ? edit("Reed discussed a pressure campaign on Cuba.", "Reed warned against invading Cuba.") : edit("Good morning.", "Good day.") } }] });
  };
  const out = await t.run({ fetchImpl });
  assert.equal(out.fact_check.verdict, "pass");
  assert.match((await t.episode()).script, /^Good day\. Reed warned against invading Cuba\./);
  assert.equal(out.fact_check.corrected.length, 2, "both rounds are on record");
  assert.equal(round, 2);
});
