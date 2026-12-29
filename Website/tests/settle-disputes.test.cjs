const { test } = require("node:test");
const assert = require("node:assert/strict");

const FILLER = "The senate met again on Monday and took no votes at all. ".repeat(20).trim();
const LINE = "Jeffries is the House leader.";
const SCRIPT = `Good morning. ${LINE} The vote was 56 to 42.\n\n${FILLER}`;
const CUT = `Good morning. The vote was 56 to 42.\n\n${FILLER}`;

// Two checkers who pass everything but argue about one line for as long as it's there.
async function setup({ genres = '["news"]', cuts = [LINE], settles = true, uphold = false, kind = "missing-context", strict = 0, onCut = async () => {} } = {}) {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { toQuery } = await import("../lib/db.ts");
  const { runCrewForEpisode } = await import("../lib/council-runner.ts");
  const db = createSqliteClient(":memory:");
  const sql = (strings, ...values) => db.all(toQuery(strings, values));
  await sql`insert into users (id, email) values ('u1', 'a@example.test')`;
  await sql`insert into shows (id, user_id, title, timezone, fact_check_council, fact_check_strict, genres) values ('s1', 'u1', 'Show', 'America/New_York', 1, ${strict}, ${genres})`;
  await sql`insert into episodes (id, show_id, title, script, show_notes) values ('e1', 's1', 'Ep', ${SCRIPT}, ${`Notes. ${LINE}`})`;
  await sql`insert into runs (id, show_id, episode_id, started_at, briefing_snapshot) values ('r1', 's1', 'e1', '2026-12-22T13:00:00Z', 'https://example.test/a says so.')`;
  const calls = { cut: 0, settled: 0 };
  const fetchImpl = async (_url, init) => {
    const [{ content: system }, { content: user }] = JSON.parse(init.body).messages;
    const reply = (value) => Response.json({ choices: [{ message: { content: typeof value === "string" ? value : JSON.stringify(value) } }] });
    if (/You cut disputed lines/.test(system)) { calls.cut++; await onCut(sql); return reply({ cuts }); }
    if (/Sentences were cut because of/.test(system)) { calls.settled++; return reply(/"answers"/.test(system) ? { answers: [0, 1].map((id) => ({ id, agrees: settles })) } : { agrees: settles }); }
    if (/correct a podcast script/i.test(system)) return reply({ edits: [] });
    if (/You raised a fact-check flag/.test(system)) return reply({ agrees: false });
    if (/"decisions"/.test(system)) return reply({ decisions: [0, 1].map((id) => ({ id, uphold, reason: "It is fine.", source: "https://example.test/a" })) });
    return reply({ notes: user.split("SOURCE MATERIAL")[0].includes(LINE) ? [{ kind, message: "Title is out of date", excerpt: LINE }] : [] });
  };
  const run = (deps = {}) => runCrewForEpisode(sql, "e1", null, { apiKey: "k", independentLookup: false, correct: true, fetchImpl, ...deps });
  const episode = async () => (await sql`select script, show_notes from episodes`)[0];
  return { sql, run, episode, calls };
}

test("a news script that only has an argued line loses the line, not its slot", async () => {
  const t = await setup();
  const out = await t.run();
  assert.equal(out.fact_check.grade.score, "A");
  assert.equal(out.fact_check.verdict, "pass");
  assert.deepEqual(await t.episode(), { script: CUT, show_notes: "Notes. " });
  assert.deepEqual(out.fact_check.corrected, [{ find: LINE, replace: "" }]);
  assert.match(out.fact_check.dismissed[0].reason, /cut from the script/);
  const { scriptReview } = await import("../lib/script-review.ts");
  assert.equal(await scriptReview("r1", t.sql), "passed");
});

test("an argued line that would fail the check can be cut too", async () => {
  const t = await setup({ kind: "wrong" });
  assert.equal((await t.run()).fact_check.grade.score, "A");
});

test("the episode is still held when the checker doesn't agree that the cut settles it", async () => {
  const t = await setup({ settles: false });
  const out = await t.run();
  assert.equal(out.fact_check.grade.score, "B");
  assert.equal((await t.episode()).script, SCRIPT);
});

test("a line the crew says is wrong, and no correction fixed, is cut and the rest passes", async () => {
  for (const genres of ['["news"]', '["sports","history"]', '["comedy"]']) {
    const t = await setup({ uphold: true, kind: "wrong", genres });
    const out = await t.run();
    assert.equal(out.fact_check.verdict, "pass");
    assert.equal(out.fact_check.grade.score, "A");
    assert.equal((await t.episode()).script, CUT);
    const { scriptReview } = await import("../lib/script-review.ts");
    assert.equal(await scriptReview("r1", t.sql), "passed");
  }
});

test("a wrong line stays held when its checker isn't satisfied, or when nothing could be cut", async () => {
  for (const options of [{ settles: false }, { cuts: ["Not in the script."] }]) {
    const t = await setup({ uphold: true, kind: "wrong", ...options });
    const out = await t.run();
    assert.equal(out.fact_check.verdict, "fail");
    assert.equal((await t.episode()).script, SCRIPT);
  }
});

test("a script that is mostly wrong isn't cut down to nothing", async () => {
  const { cutSentences, MAX_UPHELD_SHARE } = await import("../lib/settle-disputes.ts");
  const script = `Good morning. ${"A true thing happened today in town. ".repeat(4)}${"One wrong thing after another was said here today."} Bye now.`;
  assert.ok(cutSentences(`${script} ${"More true news follows here now. ".repeat(20)}`.trim(), ["One wrong thing after another was said here today."], MAX_UPHELD_SHARE));
  assert.equal(cutSentences(script, ["One wrong thing after another was said here today."], MAX_UPHELD_SHARE), null);
});

test("history shows, strict shows, a check someone presses and recorded episodes are left alone", async () => {
  for (const options of [{ genres: '["news","history"]' }, { strict: 1 }]) {
    const t = await setup(options);
    await t.run();
    assert.equal(t.calls.cut, 0);
  }
  const pressed = await setup();
  await pressed.run({ correct: false });
  assert.equal(pressed.calls.cut, 0);
  const recorded = await setup();
  await recorded.sql`update episodes set audio_url = '/audio'`;
  await recorded.run();
  assert.equal(recorded.calls.cut, 0);
});

test("a script the owner changed meanwhile is not overwritten or passed", async () => {
  const t = await setup({ onCut: (sql) => sql`update episodes set script = 'Mine now.'` });
  assert.equal((await t.run()).fact_check.grade.score, "B");
  assert.equal((await t.episode()).script, "Mine now.");
});

test("only whole sentences can be cut, once each, and only a few", async () => {
  const { cutSentences, parseCuts } = await import("../lib/settle-disputes.ts");
  const long = `Intro here. ${"One more thing happened today, they said. ".repeat(2)}${"Word ".repeat(300)}end.`;
  assert.ok(cutSentences(long, ["Intro here."]));
  assert.equal(cutSentences(SCRIPT, []), null);
  assert.equal(cutSentences(SCRIPT, ["is the House leader."]), null, "half a sentence");
  assert.equal(cutSentences(SCRIPT, ["Jeffries is the House"]), null, "no end");
  assert.equal(cutSentences(SCRIPT, ["Not in there."]), null);
  assert.equal(cutSentences(long, ["One more thing happened today, they said."]), null, "twice in the script");
  assert.equal(cutSentences("Good morning. Bye.", ["Good morning."]), null, "too much of the script");
  const pair = `Ann: Hello there.\nBob: It rained.\n${"Ann: And so on it went for a while, friends.\n".repeat(20)}`;
  assert.equal(cutSentences(pair, ["It rained."]), null, "Bob would have nothing to say");
  assert.deepEqual(parseCuts({ cuts: ["a", 1] }), []);
  assert.deepEqual(parseCuts("sorry"), []);
});
