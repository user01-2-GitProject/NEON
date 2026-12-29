// jimmy, Dec 29: "it can attempt a 'fix' once or twice but if it still fails we
// need a remake. missing entirely is not a functioning system". These run the
// real dispatch, writer, checks and queue on real SQLite. Only the AI is a
// stand-in: it writes "Try 1", "Try 2"... and the checkers stop the tries they
// are told to.
const { test, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

process.env.STORAGE_PROVIDER = "r2";
process.env.CRON_SECRET = "test-secret";
const env = {};
mock.module("@opennextjs/cloudflare", { namedExports: { getCloudflareContext: async () => ({ env }) } });

const SOURCE = "https://apnews.com/article/today";
const script = (n) => [`Good evening, this is try ${n} at the news.`,
  ...Array.from({ length: 95 }, (_, i) => `Item ${n}${i} covers a ${["council", "harbor", "school", "bridge", "library"][i % 5]} vote number ${i} held downtown.`),
  "That is the news, and thanks for listening."].join(" ");

let sql, ai;
/** `stops(n)`: does the check stop try n? "silent" makes a checker unreadable. */
function fakeAi(stops) {
  const state = { written: 0, prompts: [], fixes: 0 };
  const content = (url, init) => {
    const body = JSON.parse(init.body);
    const [system, user] = body.messages.map((m) => m.content);
    if (/researcher for a podcast/.test(system)) return { text: `STORY: The council voted [1].`, cited: true };
    if (body.plugins) return { text: "No contradictions found.", cited: true };
    if (init.headers["X-Title"] === "NEON Reputation Manager") return { text: JSON.stringify({ grade: "A", notes: [] }) };
    if (init.headers["X-Title"] === "NEON Fact Check Crew") {
      const n = Number(/this is try (\d+)/.exec(user)?.[1]);
      const how = stops(n);
      if (/You raised a fact-check flag/.test(system)) return { text: '{"agrees":true}' };
      if (/"decisions"/.test(system)) return { text: JSON.stringify({ decisions: [0, 1].map((id) => ({ id, uphold: true, reason: "The source says otherwise." })) }) };
      if (/"edits"/.test(system)) { state.fixes++; return { text: '{"edits":[]}' }; }
      if (how === "silent") return { text: "Sorry, I can't." };
      return { text: JSON.stringify({ notes: how ? [{ kind: "wrong", message: `The governor's name is wrong in try ${n}`, excerpt: "Good evening" }] : [] }) };
    }
    if (/title, script, show_notes/.test(user)) {
      state.written++;
      state.prompts.push(`${system}\n${user}`);
      return { text: JSON.stringify({ title: `City news take ${state.written}`, script: script(state.written), show_notes: "Notes" }) };
    }
    return { text: '{"notes":[]}' };
  };
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/decisions")) return new Response("busy", { status: 503 });
    const { text, cited } = content(url, init);
    return Response.json({ choices: [{ message: { content: text, ...(cited ? { annotations: [{ type: "url_citation", url_citation: { url: SOURCE, title: "AP" } }] } : {}) } }], usage: {} });
  };
  return state;
}

beforeEach(async () => {
  for (const key of Object.keys(env)) delete env[key];
  const { useDriver, sql: tag } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  sql = tag;
  const sent = [];
  env.sent = sent;
  env.JOBS = { send: async (job, opts) => void sent.push({ job, opts }) };
  env.AUDIO = { list: async () => ({ objects: [], truncated: false }) };
  await sql`insert into app_settings (key, value) values ('llm_provider', 'openrouter'), ('openrouter_api_key', 'sk-or-test')`;
  for (const m of ["warn", "error"]) mock.method(console, m, () => {});
});

const minutes = (n) => new Date(Date.now() + n * 60_000).toISOString();
const guide = "## Format\nNews\n- What time period? Today";
const addShow = (slot, extra = {}) => sql`
  insert into shows (id, title, description, style_guide, genres, cadence, schedule_time, timezone, target_minutes, next_run_at, fact_check_council, is_active)
  values ('news', 'Downtown Report', 'News', ${guide}, ${["news"]}, 'daily', '17:00', 'UTC', 5, ${slot}, 1, ${extra.active ?? true})`;

async function dispatch() {
  const { GET } = await import("../app/api/cron/dispatch/route.ts");
  const res = await GET(new Request("https://neon.test/api/cron/dispatch", { headers: { authorization: "Bearer test-secret" } }));
  assert.equal(res.status, 200);
  return res.json();
}
/** Run the queue, except recordings, until it's empty. */
async function work() {
  const { runJob } = await import("../lib/run-job.ts");
  for (let at = 0; at < env.sent.length; at++) if (env.sent[at].job.kind === "generate") await runJob(env.sent[at].job);
}
const recordings = () => env.sent.filter((s) => s.job.kind === "audio").map((s) => s.job);
const episodes = () => sql`select id, title, status, scheduled_for, audio_url from episodes order by created_at, title`;

test("a scheduled episode that keeps failing is made again until it passes, for the same slot", async () => {
  const slot = minutes(90);
  await addShow(slot);
  ai = fakeAi((n) => n <= 2);
  await dispatch();
  assert.equal(ai.written, 1);
  assert.ok(ai.fixes >= 1, "a fix is tried first");
  await work();
  assert.equal(ai.written, 3, "two remakes");
  assert.match(ai.prompts[1], /stopped by the fact check[\s\S]*name is wrong in try 1/, "the writer hears what went wrong");
  assert.doesNotMatch(ai.prompts[1], /RECENT EPISODES/, "a script nobody heard doesn't use up its stories");

  const made = await episodes();
  assert.deepEqual(made.map((e) => [e.title, e.status, e.scheduled_for]), [
    ["City news take 1", "draft", null], ["City news take 2", "draft", null], ["City news take 3", "draft", slot],
  ], "the stopped drafts are kept, and the slot goes to the last one");
  assert.deepEqual(recordings().map((j) => j.episodeId), [made[2].id], "only the one that passed is read aloud");

  // The recording is done: it waits for the slot like any other episode.
  const { publishIfReady } = await import("../lib/council.ts");
  await sql`update episodes set audio_url = '/a.mp3' where id = ${made[2].id}`;
  assert.equal(await publishIfReady(sql, { episodeId: made[2].id, showId: "news", status: "draft", audioUrl: "/a.mp3", optedIn: true, verdict: "pass" }), true);
  assert.equal((await episodes())[2].status, "scheduled");
  const { remakeMissedSlots } = await import("../lib/remake.ts");
  await sql`update runs set finished_at = ${minutes(-30)}, status = 'done'`;
  assert.equal(await remakeMissedSlots(sql), 0, "a filled slot is left alone");
});

test("a check that never answers leads to a remake too", async () => {
  await addShow(minutes(90));
  ai = fakeAi((n) => (n === 1 ? "silent" : false));
  await dispatch();
  await work();
  assert.equal(ai.written, 2);
  assert.equal(recordings().length, 1);
});

test("it stops after three remakes, and nothing unchecked airs", async () => {
  await addShow(minutes(90));
  ai = fakeAi(() => true);
  await dispatch();
  await work();
  const { MAX_REMAKES, remakeMissedSlots } = await import("../lib/remake.ts");
  assert.equal(ai.written, 1 + MAX_REMAKES);
  assert.equal(recordings().length, 0);
  assert.ok((await episodes()).every((e) => e.status === "draft" && !e.audio_url));
  await sql`update runs set finished_at = ${minutes(-30)}`;
  assert.equal(await remakeMissedSlots(sql), 0, "the hourly check doesn't start over");
  assert.equal(ai.written, 1 + MAX_REMAKES);
});

test("a slot that was filled while a remake was being written stays filled", async () => {
  const slot = minutes(90);
  await addShow(slot);
  ai = fakeAi((n) => n === 1);
  await dispatch();
  // The owner uploads a recording for the stopped draft before the remake is ready.
  await sql`update episodes set audio_url = '/hand.mp3', status = 'scheduled'`;
  await work();
  assert.deepEqual((await episodes()).map((e) => [e.title, e.status, e.scheduled_for]), [["City news take 1", "scheduled", slot]]);
  assert.equal(ai.written, 2, "and no further remake starts");
  assert.equal(recordings().length, 0);
});

test("an episode that passes first time is made once", async () => {
  await addShow(minutes(90));
  ai = fakeAi(() => false);
  await dispatch();
  await work();
  assert.equal(ai.written, 1);
  assert.equal(recordings().length, 1);
});

test("Generate now: a stopped episode is made again, and the page follows it", async () => {
  await addShow(null);
  await sql`update shows set cadence = 'manual'`;
  ai = fakeAi((n) => n === 1);
  await sql`insert into runs (id, show_id, status) values ('pressed', 'news', 'running')`;
  const { runJob } = await import("../lib/run-job.ts");
  await runJob({ kind: "generate", runId: "pressed", args: ["news", "external", undefined, undefined, "pressed"], finishAudio: true });
  const { remakeOf } = await import("../lib/remake.ts");
  const next = await remakeOf("pressed", sql);
  assert.ok(next.runId);
  assert.equal(next.runId, env.sent.at(-1).job.runId);
  await work();
  assert.equal(ai.written, 2);
  assert.equal(recordings()[0].runId, next.runId);
  const all = await sql`select id, attempt_count from runs order by attempt_count`;
  assert.deepEqual(all.map((r) => r.attempt_count), [0, 1]);

  const { makeEpisodeAudio } = await import("../components/generation-client.ts");
  const answer = await makeEpisodeAudio("e", "pressed", async () => Response.json({ complete: true, held: true, remakeRunId: next.runId }));
  assert.deepEqual(answer, { held: true, remakeRunId: next.runId });
});

test("an episode plan stays on for the remake and is used up after it", async () => {
  await addShow(minutes(90));
  await sql`insert into show_briefings (id, show_id, filename, content_md) values ('plan', 'news', 'plan.md', ${"---\ntitle: The Harbor Vote\nstatus: ready\n---\nCover the harbor vote."})`;
  ai = fakeAi((n) => n === 1);
  await dispatch();
  const active = async () => (await sql`select is_active from show_briefings`)[0].is_active;
  assert.equal(await active(), true);
  await work();
  assert.deepEqual((await episodes()).map((e) => e.title), ["The Harbor Vote", "The Harbor Vote"]);
  assert.equal(await active(), false);
});

/** A slot whose only try was stopped half an hour ago, and no remake came. */
async function stopped(slot, { cancelled = false } = {}) {
  await sql`insert into episodes (id, show_id, title, script, status, scheduled_for) values ('held', 'news', 'Held', 'Words.', 'draft', ${slot})`;
  await sql`insert into runs (id, show_id, episode_id, status, scheduled_for, attempt_count, started_at, finished_at, fact_check)
    values ('first', 'news', 'held', ${cancelled ? "cancelled" : "done"}, ${slot}, 1, ${minutes(-40)}, ${minutes(-30)}, ${JSON.stringify({ notes: [], verdict: "fail", council: { verdict: "fail" } })})`;
}

test("the hourly pass picks up a slot whose remake never came", async () => {
  const { remakeMissedSlots } = await import("../lib/remake.ts");
  await addShow(minutes(24 * 60));
  await stopped(minutes(60));
  assert.equal(await remakeMissedSlots(sql), 1);
  assert.equal(await remakeMissedSlots(sql), 0, "one at a time");
  // That worker died: the next pass carries on counting.
  await sql`update runs set status = 'failed', started_at = ${minutes(-28)}, finished_at = ${minutes(-25)} where scheduled_for is null`;
  assert.equal(await remakeMissedSlots(sql), 1);
  assert.equal((await sql`select max(attempt_count) as n from runs where scheduled_for is null`)[0].n, 2);
  assert.equal(env.sent.at(-1).opts.delaySeconds, 240, "a try that broke off gets a pause");
});

test("the hourly pass leaves these alone", async () => {
  const { remakeMissedSlots, LATE_HOURS } = await import("../lib/remake.ts");
  await addShow(minutes(24 * 60));
  const only = async (why, slot, change, opts) => {
    await sql`delete from runs`;
    await sql`delete from episodes`;
    await sql`update shows set is_active = true, narration_mode = 'auto'`;
    await stopped(slot, opts);
    await change?.();
    assert.equal(await remakeMissedSlots(sql), 0, why);
  };
  await only("long past", minutes(-LATE_HOURS * 60 - 5));
  await only("cancelled by a person", minutes(60), null, { cancelled: true });
  await only("the show is paused", minutes(60), () => sql`update shows set is_active = false`);
  await only("the owner records it", minutes(60), () => sql`update shows set narration_mode = 'external'`);
  await only("the checks may still be going", minutes(60), () => sql`update runs set finished_at = ${minutes(-5)}`);
  await only("published by hand", minutes(60), () => sql`insert into episodes (id, show_id, title, status, published_at) values ('hand', 'news', 'By hand', 'published', ${minutes(-10)})`);
  await only("no key for the checks", minutes(60), () => sql`delete from app_settings where key = 'openrouter_api_key'`);
});

test("a script that is still being corrected isn't called stopped", async () => {
  const { scriptReview } = await import("../lib/script-review.ts");
  await addShow(minutes(24 * 60));
  await stopped(minutes(60));
  const save = (fc) => sql`update runs set finished_at = ${minutes(-1)}, fact_check = ${JSON.stringify(fc)}`;
  await save({ notes: [], verdict: "fail", council: { verdict: "fail" }, correcting: true });
  assert.equal(await scriptReview("first", sql), "pending");
  await save({ notes: [], verdict: "fail", council: { verdict: "fail" } });
  assert.equal(await scriptReview("first", sql), "held");
});

test("a remake isn't one more episode on a member's plan", async () => {
  const { getUsage } = await import("../lib/limits.ts");
  await addShow(null);
  await sql`insert into users (id, email) values ('u', 'u@example.test')`;
  await sql`update shows set user_id = 'u'`;
  await sql`insert into runs (show_id, status, attempt_count, cost_cents) values ('news', 'done', 0, 3), ('news', 'done', 1, 4), ('news', 'done', 2, 5)`;
  assert.deepEqual(await getUsage(sql, "u"), { episodes: 1, costCents: 12 });
});
