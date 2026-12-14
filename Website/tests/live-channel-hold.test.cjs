// NEON Live airing only what has audio, against a real SQLite copy of the D1
// schema: holding unvoiced lines, giving up on dead ones, bumper masters, the
// voicing claim, and the background voicing loop.
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

let sql;
let ch;
let ids;
beforeEach(async () => {
  const { useDriver, sql: tag } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  sql = tag;
  ch = await import("../lib/live-channel.ts");
  ids = await ch.ensureChannel(sql);
});

const iso = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();

/** Queue one host line at `offsetMs` from now with the given audio status. */
async function line(text, offsetMs, status, extra = {}) {
  const [id] = await ch.queueLines(sql, ids, [{ speaker: "rex", segment: "host", text }], Date.now() + offsetMs);
  await sql`update live_turns set audio_status = ${status} where id = ${id}`;
  if (extra.createdAt) await sql`update live_turns set created_at = ${extra.createdAt} where id = ${id}`;
  return id;
}

async function turn(id) {
  return (await sql`select air_at, audio_status, dropped, seq from live_turns where id = ${id}`)[0];
}

const msFromNow = (at) => new Date(at).getTime() - Date.now();

test("a due line without audio is held, and everything after it moves with it", async () => {
  const aired = await line("Already aired.", -10_000, "ready");
  const due = await line("Still being voiced.", 2_000, "pending");
  const after = await line("Ready, but comes after.", 10_000, "ready");
  const later = await line("Also pending, later.", 15_000, "pending");
  const before = { aired: (await turn(aired)).air_at, after: msFromNow((await turn(after)).air_at) };

  await ch.holdUnready(sql, ids.sessionId);

  assert.equal((await turn(aired)).air_at, before.aired, "aired lines never move");
  const dueAt = msFromNow((await turn(due)).air_at);
  assert.ok(Math.abs(dueAt - ch.HOLD_AHEAD_SECONDS * 1000) < 1000, `held to ~${ch.HOLD_AHEAD_SECONDS}s out, got ${dueAt}ms`);
  const shift = dueAt - 2_000;
  assert.ok(Math.abs(msFromNow((await turn(after)).air_at) - (before.after + shift)) < 1000, "later lines keep their spacing");
  assert.ok(msFromNow((await turn(later)).air_at) > msFromNow((await turn(after)).air_at), "order is kept");

  // Polls that land while it's still pending keep it about HOLD_AHEAD out; never runaway.
  await ch.holdUnready(sql, ids.sessionId);
  await ch.holdUnready(sql, ids.sessionId);
  assert.ok(msFromNow((await turn(due)).air_at) <= ch.HOLD_AHEAD_SECONDS * 1000 + 500);

  // Once it has audio, nothing is due without audio, so nothing moves.
  await sql`update live_turns set audio_status = 'ready' where id = ${due}`;
  const settled = (await turn(due)).air_at;
  await ch.holdUnready(sql, ids.sessionId);
  assert.equal((await turn(due)).air_at, settled);
});

test("lines that aired without audio are marked failed so players skip them", async () => {
  const stuck = await line("Aired a minute ago, never voiced.", -60_000, "pending");
  await ch.holdUnready(sql, ids.sessionId);
  const t = await turn(stuck);
  assert.equal(t.audio_status, "failed");
  assert.equal(t.dropped, false);
});

test("a due line that failed, or waited too long, is dropped instead of holding the show", async () => {
  const failed = await line("Voice failed.", 1_000, "failed");
  const ancient = await line("Written six minutes ago.", 2_000, "pending", { createdAt: iso(-6 * 60_000) });
  const fine = await line("Ready and due.", 3_000, "ready");
  await ch.holdUnready(sql, ids.sessionId);
  assert.equal((await turn(failed)).dropped, true);
  assert.equal((await turn(ancient)).dropped, true);
  assert.equal((await turn(fine)).dropped, false);
});

test("lines far in the future are left alone", async () => {
  const future = await line("Two minutes out.", 120_000, "pending");
  const at = (await turn(future)).air_at;
  await ch.holdUnready(sql, ids.sessionId);
  assert.equal((await turn(future)).air_at, at);
});

test("bumper masters: created once, below seq 0, invisible to feeds and cursors", async () => {
  const first = await ch.ensureBumpers(sql, ids, "news");
  assert.ok(first.length >= ch.STATION_IDS.length);
  const again = await ch.ensureBumpers(sql, ids, "news");
  assert.deepEqual(again.sort(), first.sort(), "no duplicates; the same masters still need voicing");

  const masters = await ch.bumperMasters(sql, ids.sessionId);
  assert.ok(masters.every((m) => m.audio_status === "pending"));
  const seqs = await sql`select seq from live_turns where segment = 'bumper'`;
  assert.ok(seqs.every((r) => r.seq < 0));
  assert.equal(new Set(seqs.map((r) => r.seq)).size, seqs.length);

  // Host lines keep counting up from 1, unaffected by the masters.
  const id = await line("First host line.", 5_000, "ready");
  assert.equal((await turn(id)).seq, 1);

  const { listTurns } = await import("../lib/live.ts");
  await sql`update live_turns set air_at = ${iso(-1000)} where id = ${id}`;
  const listed = await listTurns(sql, ids.sessionId, 0);
  assert.deepEqual(listed.map((t) => t.text), ["First host line."]);
  const fed = await ch.feed(sql, ids, 0, false);
  assert.deepEqual(fed.turns.map((t) => t.text), ["First host line."]);
});

test("only voiced filler is offered: never the topic card, never unvoiced masters", async () => {
  await ch.ensureBumpers(sql, ids, "news");
  assert.deepEqual(await ch.readyBumpers(sql, ids.sessionId), []);
  await sql`update live_turns set audio_status = 'ready', audio_url = '/api/live/turns/' || id || '/audio' where segment = 'bumper'`;
  const offered = await ch.readyBumpers(sql, ids.sessionId, 50);
  assert.ok(offered.length >= ch.STATION_IDS.length);
  assert.ok(offered.every((b) => !b.text.startsWith("Today on NEON Live")));
  assert.ok(offered.every((b) => b.audio_url.startsWith("/api/live/turns/")));
  const fed = await ch.feed(sql, ids, 0, false);
  assert.equal(fed.bumpers.length, Math.min(8, offered.length));
});

test("a cold start reuses voiced masters, so the lead-in is ready at once", async () => {
  await ch.ensureBumpers(sql, ids, "news");
  const station = "You're tuned to NEON Live, on the Needlessly Engineered Online Network.";
  await sql`update live_turns set audio_status = 'ready', audio_url = '/api/live/turns/master/audio' where segment = 'bumper' and text = ${station}`;
  const state = await ch.getState(sql);
  const leadIn = await ch.wake(sql, ids, state);
  const rows = await sql`select text, audio_status, audio_url, segment from live_turns where segment = 'leadin' order by seq`;
  assert.equal(rows.length, leadIn.length);
  assert.equal(rows[0].text, station);
  assert.equal(rows[0].audio_status, "ready");
  assert.equal(rows[0].audio_url, "/api/live/turns/master/audio");
  assert.equal(rows.at(-1).audio_status, "pending", "the topic card wasn't voiced yet, so it waits its turn");

  // The feed serves the reused audio, not a URL for the copy (which has no bytes).
  await sql`update live_turns set air_at = ${iso(-500)} where segment = 'leadin' and text = ${station}`;
  const fed = await ch.feed(sql, ids, 0, false);
  assert.equal(fed.turns[0].audio_url, "/api/live/turns/master/audio");
});

test("voicing order: queued lines by air time first, then bumper masters; history is skipped", async () => {
  await ch.ensureBumpers(sql, ids, "news");
  const old = await line("Aired long ago.", -120_000, "pending");
  const second = await line("Second.", 20_000, "pending");
  const first = await line("First.", 10_000, "failed");
  await line("Ready already.", 5_000, "ready");
  const order = await ch.unvoicedLines(sql, ids.sessionId, 50);
  assert.deepEqual(order.slice(0, 2), [first, second]);
  assert.ok(!order.includes(old));
  const masterIds = new Set((await ch.bumperMasters(sql, ids.sessionId)).map((m) => m.id));
  assert.ok(order.slice(2).every((id) => masterIds.has(id)));
});

test("a line is claimed by one voicing job at a time", async () => {
  const id = await line("Claim me.", 10_000, "pending");
  assert.equal(await ch.claimVoicing(sql, id), true);
  assert.equal(await ch.claimVoicing(sql, id), false);
  // A stale claim (crashed job) can be taken over.
  await sql`update live_turns set voice = 'voicing@2000-01-01T00:00:00.000Z' where id = ${id}`;
  assert.equal(await ch.claimVoicing(sql, id), true);
  // The claim never leaks into the room transcript as a voice.
  await sql`update live_turns set air_at = ${iso(-1000)} where id = ${id}`;
  const { listTurns } = await import("../lib/live.ts");
  const [listed] = await listTurns(sql, ids.sessionId, 0);
  assert.equal(listed.voice, null);
  // Ready lines can't be claimed.
  await sql`update live_turns set audio_status = 'ready' where id = ${id}`;
  assert.equal(await ch.claimVoicing(sql, id), false);
});

test("a heartbeat needs a job only when something is waiting or missing", async () => {
  assert.equal(await ch.channelNeedsWork(sql, ids.sessionId), true, "no bumpers yet");
  await ch.ensureBumpers(sql, ids, "news");
  await sql`update live_turns set audio_status = 'ready' where segment = 'bumper'`;
  // Enough queued, all voiced: nothing to do.
  await ch.queueLines(sql, ids, Array.from({ length: 40 }, (_, i) => ({ speaker: "rex", segment: "host", text: `Line ${i} with a few more words to fill the time.` })), Date.now() + 1000);
  await sql`update live_turns set audio_status = 'ready' where segment = 'host'`;
  assert.equal(await ch.channelNeedsWork(sql, ids.sessionId), false);
  // One line waiting for audio: start a job.
  await line("Needs a voice.", 400_000, "pending");
  assert.equal(await ch.channelNeedsWork(sql, ids.sessionId), true);
});

test("voiceWaiting claims each line once, skips lines another job holds, and stops at the deadline", async () => {
  const { voiceWaiting } = await import("../lib/live-channel-runtime.ts");
  let queue = ["a", "b", "c"];
  const spoken = [];
  const deps = {
    unvoiced: async () => queue,
    claim: async (id) => id !== "b", // another job has b
    speak: async (id) => {
      spoken.push(id);
      queue = queue.filter((q) => q !== id);
      return true;
    },
    now: () => 0,
  };
  assert.equal(await voiceWaiting("s", 1, deps), 2);
  assert.deepEqual(spoken, ["a", "c"]);

  // Past the deadline nothing is voiced.
  spoken.length = 0;
  queue = ["d"];
  assert.equal(await voiceWaiting("s", 1, { ...deps, now: () => 5 }), 0);
  assert.deepEqual(spoken, []);

  // A line that keeps failing is tried once per pass, not in a tight loop.
  let tries = 0;
  queue = ["e"];
  await voiceWaiting("s", 1, { ...deps, speak: async () => (tries++, false) });
  assert.equal(tries, 1);
});

test("players fill with a bumper only while the hosts are on, and not forever", () => {
  const { shouldFill, MAX_FILLERS_IN_A_ROW, FILL_GAP_SECONDS } = ch;
  const base = { mode: "live", nextAirIn: 10, nextLineWaiting: false, fillersInARow: 0, hasBumpers: true };
  assert.equal(shouldFill(base), true);
  assert.equal(shouldFill({ ...base, nextAirIn: FILL_GAP_SECONDS - 1 }), false, "the next line is about to start");
  assert.equal(shouldFill({ ...base, nextAirIn: 1, nextLineWaiting: true }), true, "aired but still being voiced");
  assert.equal(shouldFill({ ...base, nextAirIn: null }), true, "hosts writing the next segment");
  assert.equal(shouldFill({ ...base, mode: "warming" }), true);
  assert.equal(shouldFill({ ...base, mode: "episodes" }), false, "replay plays episodes instead");
  assert.equal(shouldFill({ ...base, mode: "off" }), false);
  assert.equal(shouldFill({ ...base, hasBumpers: false }), false);
  assert.equal(shouldFill({ ...base, fillersInARow: MAX_FILLERS_IN_A_ROW }), false);
});

test("turning the channel off invalidates a pending pass and blocks new bumpers", async () => {
  await ch.getState(sql);
  await sql`insert into app_settings (key, value) values (${ch.CHANNEL_PASS_KEY}, 'future')`;
  await ch.updateChannel(sql, ids.sessionId, { enabled: false });
  assert.equal((await sql`select key from app_settings where key = ${ch.CHANNEL_PASS_KEY}`).length, 0);
  assert.deepEqual(await ch.ensureBumpers(sql, ids, "news"), []);
  assert.equal(await ch.channelNeedsWork(sql, ids.sessionId), false);
});

test("an incremental poll keeps the current host on air without replaying the line", async () => {
  const id = await line("Still speaking.", -3000, "ready");
  const first = await ch.feed(sql, ids, 0, false);
  assert.equal(first.mode, "live");
  const cursor = first.turns.at(-1).seq;
  const next = await ch.feed(sql, ids, cursor, false);
  assert.deepEqual(next.turns, []);
  assert.equal(next.mode, "live");
  await sql`update live_turns set air_at = ${iso(-65000)} where id = ${id}`;
  assert.equal((await ch.feed(sql, ids, cursor, false)).mode, "episodes");
});

test("a quiet channel wakes once per audience, including after expiry", async () => {
  const beat = (id) => ch.recordViewer(sql, id, ids.sessionId);
  assert.deepEqual(await beat("listener1"), { wasIdle: true, viewers: 1 });
  assert.deepEqual(await beat("listener1"), { wasIdle: false, viewers: 1 });
  assert.deepEqual(await beat("listener2"), { wasIdle: false, viewers: 2 });
  await sql`update live_channel_viewers set last_seen_at = ${iso(-61000)} where viewer_id = 'listener1'`;
  assert.equal(await ch.activeViewers(sql), 1);
  await sql`update live_channel_viewers set last_seen_at = ${iso(-61000)}`;
  assert.equal(await ch.activeViewers(sql), 0);
  assert.deepEqual(await beat("listener1"), { wasIdle: true, viewers: 1 });
});

test("the channel airs the picked genre only when it has episodes, and says so", async () => {
  await sql`insert into shows (id, title, genres, is_active) values ('desk', 'The Prompt Desk', '[]', 1)`;
  await sql`insert into episodes (id, show_id, title, status, published_at) values ('e1', 'desk', 'Prompt tips', 'published', '2026-12-14T10:00:00Z')`;
  // No news episodes yet: the channel is labelled for what it actually airs.
  assert.equal(await ch.airingGenre(sql, "news"), ch.ALL_SHOWS);
  assert.deepEqual(await ch.headlines(sql, "news"), []);
  assert.deepEqual(await ch.headlines(sql, ch.ALL_SHOWS), ["Prompt tips (The Prompt Desk)"]);
  assert.equal((await ch.feed(sql, ids, 0, false)).genre_label, "All shows");

  await sql`insert into shows (id, title, genres, is_active) values ('cafe', 'Political Coffee Break', '["news"]', 1)`;
  await sql`insert into episodes (id, show_id, title, status, published_at) values ('e2', 'cafe', 'Budget vote', 'published', '2026-12-14T09:00:00Z')`;
  assert.equal(await ch.airingGenre(sql, "news"), "news");
  assert.deepEqual(await ch.headlines(sql, "news"), ["Budget vote (Political Coffee Break)"]);
  assert.equal((await ch.feed(sql, ids, 0, false)).genre_label, "News");
});
