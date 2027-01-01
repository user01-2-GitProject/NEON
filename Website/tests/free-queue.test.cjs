const { test } = require("node:test");
const assert = require("node:assert/strict");
const { addShow, fresh } = require("./helpers/members.cjs");
const m = require("../lib/membership.ts");
const q = require("../lib/free-queue.ts");
const { FREE_QUEUE_DUE_SQL } = require("../lib/free-queue-due.ts");

/** `count` members with a standard episode each, asked for a second apart. */
async function line(sql, count) {
  const runs = [];
  const config = await m.getMembershipConfig();
  for (let i = 0; i < count; i++) {
    const user = `m${i}`;
    await sql`insert into users (id, email) values (${user}, ${`${user}@example.com`})`;
    const show = await addShow(user);
    const now = new Date(Date.now() - 60_000 + i * 1000);
    runs.push(await m.takeEpisode(sql, await m.memberState(sql, user, config), { userId: user, showId: show, kind: "standard", minutes: 10, now }));
  }
  return runs;
}
const status = async (sql, id) => (await sql`select status from runs where id = ${id}`)[0].status;
const pump = async (sql) => {
  const started = [];
  await q.pumpFreeQueue(sql, async (run) => void started.push(run.id));
  return started;
};
const due = async () => {
  const { getSql } = require("../lib/db.ts");
  return (await getSql().query(FREE_QUEUE_DUE_SQL)).length > 0;
};

test("oldest first, a few at a time, and everyone sees their place", async () => {
  const sql = await fresh();
  const runs = await line(sql, 4);
  const config = await m.getMembershipConfig();
  assert.equal((await q.makingRun(sql, runs[2], config)).position, 3);
  assert.deepEqual(await pump(sql), runs.slice(0, 2));
  assert.deepEqual(await pump(sql), [], "both places are taken");
  const third = await q.makingRun(sql, runs[2], config);
  assert.deepEqual([third.state, third.position, third.waiting_for], ["waiting", 1, "turn"]);
  assert.equal((await q.makingRun(sql, runs[0], config)).state, "making");
  await sql`update runs set status = 'done', model = 'x' where id = ${runs[0]}`;
  assert.deepEqual(await pump(sql), [runs[2]]);
});

test("two workers looking at the line at once never start the same episode", async () => {
  const sql = await fresh();
  const runs = await line(sql, 4);
  const [a, b] = await Promise.all([pump(sql), pump(sql)]);
  assert.deepEqual([...a, ...b].sort(), runs.slice(0, 2).sort());
});

test("busy free AI: back in line with a longer wait each time, and in the end the day is given back", async () => {
  const sql = await fresh();
  const [run] = await line(sql, 1);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(q.waitMinutes), [5, 10, 20, 40, 80, 120, 120]);
  await pump(sql);
  assert.equal(await q.waitAgain(sql, run, "The free AI was busy."), true);
  const seen = await q.makingRun(sql, run, await m.getMembershipConfig());
  assert.deepEqual([seen.state, seen.waiting_for], ["waiting", "free_ai"]);
  assert.ok(new Date(seen.next_try_at) > new Date(Date.now() + 4 * 60_000));
  assert.deepEqual(await pump(sql), [], "not before its time");
  for (let i = 1; i < q.MAX_FREE_TRIES; i++) {
    assert.equal(await status(sql, run), "queued");
    await sql`update runs set next_attempt_at = null where id = ${run}`;
    assert.deepEqual(await pump(sql), [run]);
    await q.waitAgain(sql, run, "The free AI was busy.");
  }
  assert.equal(await status(sql, run), "failed");
  assert.equal((await m.memberState(sql, "m0", await m.getMembershipConfig())).usage.standard, 0);
});

test("when today's free AI is used up the line waits for tomorrow", async () => {
  const sql = await fresh({ freeRequestsPerDay: 10, freeRequestsReserved: 8 });
  const [run] = await line(sql, 1);
  await sql`insert into llm_calls (run_id, job, model, usd) values ('r', 'script', 'z-ai/glm-5.3:free', 0), ('r', 'script', 'a/b:free (451)', 0), ('r', 'script', 'paid/model', 1)`;
  await sql`insert into llm_calls (run_id, job, model, usd) values ('r', 'script', 'z-ai/glm-5.3:free (429)', 0)`;
  assert.deepEqual(await pump(sql), []);
  const seen = await q.makingRun(sql, run, await m.getMembershipConfig());
  assert.equal(seen.waiting_for, "tomorrow");
  assert.match(seen.next_try_at, /T00:00:00\.000Z$/);
  await sql`delete from llm_calls where model like '%(429)'`;
  assert.deepEqual(await pump(sql), [run]);
});

test("a worker that died doesn't lose the episode", async () => {
  const sql = await fresh();
  const [run] = await line(sql, 1);
  assert.equal(await due(), true);
  await pump(sql);
  assert.equal(await due(), false);
  await sql`update runs set heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-20 minutes') where id = ${run}`;
  assert.equal(await due(), true);
  await pump(sql);
  assert.equal(await status(sql, run), "queued");
});

test("a finished or cancelled episode never goes back in line", async () => {
  const sql = await fresh();
  const [done, cancelled] = await line(sql, 2);
  await pump(sql);
  await sql`update runs set status = 'done', model = 'x' where id = ${done}`;
  await sql`update runs set status = 'cancelled' where id = ${cancelled}`;
  assert.equal(await q.waitAgain(sql, done, "x"), false);
  assert.equal(await q.waitAgain(sql, cancelled, "x"), false);
});

test("switched off, nothing in the line starts", async () => {
  const sql = await fresh();
  await line(sql, 1);
  await m.saveMembershipConfig({ live: false });
  assert.deepEqual(await pump(sql), []);
});

test("a member's scheduled episode is that show's free one for the day; NEON's own shows go ahead", async () => {
  const sql = await fresh();
  const { decideScheduledBatch } = require("../lib/limits.ts");
  const shows = { ann: await addShow("ann"), second: await addShow("ann"), paid: await addShow("bo", { voice: "elevenlabs:x" }), boss: await addShow("boss") };
  const at = new Date().toISOString();
  for (const [id, show] of Object.entries(shows)) await sql`insert into runs (id, show_id, status, scheduled_for, attempt_count) values (${id}, ${show}, 'running', ${at}, 1)`;
  const { allowed, skipped } = await decideScheduledBatch(sql, Object.entries(shows).map(([id, show_id]) => ({ id, show_id })));
  assert.deepEqual(allowed, ["boss"]);
  assert.deepEqual(skipped.map((s) => s.runId), ["paid"]);
  assert.match(skipped[0].reason, /cloned or paid voice/);
  assert.equal(await status(sql, "ann"), "queued");
  assert.equal(await status(sql, "second"), "queued", "each show has its own");
  assert.deepEqual((await pump(sql)).sort(), ["ann", "second"]);
  // The same show can't have another one today.
  await sql`insert into runs (id, show_id, status, scheduled_for, attempt_count) values ('again', ${shows.ann}, 'running', ${new Date(Date.now() + 1000).toISOString()}, 1)`;
  const later = await decideScheduledBatch(sql, [{ id: "again", show_id: shows.ann }]);
  assert.match(later.skipped[0].reason, /for this show/);
});
