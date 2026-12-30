const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSqliteClient } = require("../lib/db-sqlite.ts");
const { toQuery } = require("../lib/db.ts");
const { recheckHeld } = require("../lib/recheck.ts");

const at = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString();
const FAIL = JSON.stringify({ council: { verdict: "fail" }, grade: { score: "D" } });
const PASS = JSON.stringify({ council: { verdict: "pass" }, grade: { score: "A" } });

async function setup({ slot = at(30), ended = at(-50), factCheck = FAIL, error = null, audio = null, status = "draft", attempts = 1, mode = "auto", then = PASS } = {}) {
  const db = createSqliteClient(":memory:");
  const sql = (strings, ...values) => db.all(toQuery(strings, values));
  await sql`insert into users (id, email) values ('u1', 'a@example.test')`;
  await sql`insert into shows (id, user_id, title, fact_check_council, genres, is_active, narration_mode) values ('s1', 'u1', 'Show', 1, '["news"]', 1, ${mode})`;
  await sql`insert into episodes (id, show_id, title, script, status, audio_url, scheduled_for) values ('e1', 's1', 'Ep', 'Words.', ${status}, ${audio}, ${slot})`;
  await sql`insert into runs (id, show_id, episode_id, status, started_at, finished_at, heartbeat_at, scheduled_for, fact_check, error, attempt_count) values ('r1', 's1', 'e1', 'done', ${ended}, ${ended}, ${ended}, ${slot}, ${factCheck}, ${error}, ${attempts})`;
  const checks = [];
  const read = [];
  const go = () => recheckHeld(sql,
    async (_sql, id, user, deps) => { checks.push({ id, user, deps }); if (then) await sql`update runs set fact_check = ${then} where id = 'r1'`; return { ok: Boolean(then), reason: "failed" }; },
    async (id, run) => { read.push([id, run]); return true; });
  return { sql, go, checks, read };
}

test("a failed or broken-off check is done again, and a pass is read aloud", async () => {
  for (const factCheck of [FAIL, null]) {
    const t = await setup({ factCheck });
    assert.equal(await t.go(), 1);
    assert.equal(t.checks[0].id, "e1");
    assert.equal(t.checks[0].deps.correct, true);
    assert.deepEqual(t.read, [["e1", "r1"]]);
  }
});

test("a check that fails again isn't read aloud, and is tried twice at most", async () => {
  const t = await setup({ then: FAIL });
  assert.equal(await t.go(), 0);
  assert.equal(await t.go(), 0);
  assert.equal(t.checks.length, 1, "not again within 20 minutes");
  await t.sql`update runs set heartbeat_at = ${at(-30)}`;
  await t.go();
  await t.sql`update runs set heartbeat_at = ${at(-30)}`;
  await t.go();
  assert.equal(t.checks.length, 2);
  assert.equal(t.read.length, 0);
});

test("episodes that are fine, held for another reason, recorded, too late or still being checked are left alone", async () => {
  for (const options of [
    { factCheck: PASS }, { error: "Held as a draft: no current facts" }, { audio: "/a.mp3" }, { status: "published" },
    { slot: at(-200) }, { ended: at(-5) }, { mode: "external" },
  ]) {
    const t = await setup(options);
    await t.go();
    assert.equal(t.checks.length, 0, JSON.stringify(options));
  }
});

test("a slot someone already filled by hand doesn't get a second episode", async () => {
  const t = await setup();
  await t.sql`insert into episodes (id, show_id, title, status, created_at) values ('e2', 's1', 'By hand', 'published', ${at(5)})`;
  await t.go();
  assert.equal(t.checks.length, 0);
});

test("an episode that took five tries to write still gets its two new checks", async () => {
  const t = await setup({ attempts: 5, then: FAIL });
  for (let i = 0; i < 3; i++) {
    await t.go();
    await t.sql`update runs set heartbeat_at = ${at(-30)}`;
  }
  assert.equal(t.checks.length, 2);
});
