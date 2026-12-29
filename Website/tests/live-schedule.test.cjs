const { test } = require("node:test");
const assert = require("node:assert/strict");

const owner = { userId: "o1", email: "o@x.com", role: "owner", ownerApproved: true, tokenId: null, tokenLabel: null };
const agent = { userId: "o1", email: "o@x.com", role: "owner", ownerApproved: true, tokenId: "t1", tokenLabel: "agent:iggy" };
const member = { userId: "m1", email: "m@x.com", role: "member", ownerApproved: false, tokenId: null, tokenLabel: null };

test("live schedule: eastern times read and convert right", async () => {
  const s = await import("../lib/live-schedule.ts");
  // Winter: 8 PM ET is 1 AM UTC the next day. Summer: 8 PM EDT is midnight UTC.
  assert.equal(s.easternToIso("2026-12-28", "20:00"), "2026-12-29T01:00:00.000Z");
  assert.equal(s.easternToIso("2027-07-04", "20:00"), "2027-07-05T00:00:00.000Z");
  assert.equal(s.easternLabel("2026-12-29T01:00:00.000Z"), "Mon, Dec 28 · 8:00 PM ET");
  assert.throws(() => s.easternToIso("2026-13-01", "20:00"), (e) => e.status === 400);
  assert.throws(() => s.easternToIso("2026-12-28", ""), (e) => e.status === 400);
});

test("live schedule: who can schedule, the pinned thread, and on-time start and end", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { useDriver, sql } = await import("../lib/db.ts");
  const s = await import("../lib/live-schedule.ts");
  const due = await import("../lib/live-due.ts");
  const forum = await import("../lib/forum.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, role, owner_approved) values ('o1', 'o@x.com', 'owner', 1), ('m1', 'm@x.com', 'member', 0)`;

  const now = new Date("2026-12-26T23:00:00Z");
  const body = { title: " Diamond  Hands live ", topic: "The Fed and your 401k", date: "2026-12-28", time: "20:00", length_minutes: 45 };
  assert.throws(() => s.checkSchedule({ ...body, topic: "" }, now), (e) => e.status === 400);
  assert.throws(() => s.checkSchedule({ ...body, date: "2026-12-20" }, now), (e) => e.status === 400);
  assert.throws(() => s.checkSchedule({ ...body, length_minutes: 7 }, now), (e) => e.status === 400);
  assert.throws(() => s.checkSchedule({ ...body, date: "2027-06-01" }, now), (e) => e.status === 400);
  const input = s.checkSchedule(body, now);
  assert.equal(input.title, "Diamond Hands live");
  assert.equal(input.startsAt, "2026-12-29T01:00:00.000Z");

  // Members can't; owners and their agent tokens can.
  await assert.rejects(() => s.scheduleLive(sql, member, input), (e) => e.status === 403);
  const { session, thread_id } = await s.scheduleLive(sql, owner, input);
  assert.equal(session.status, "scheduled");
  assert.equal(session.length_minutes, 45);
  assert.equal(session.forum_thread_id, thread_id);
  const thread = await forum.getThread(sql, thread_id);
  assert.equal(thread.category, "live");
  assert.equal(thread.pinned, true);
  assert.match(thread.title, /^LIVE: Diamond Hands live · Mon, Dec 28 · 8:00 PM ET$/);
  assert.match(thread.body, /Topic: The Fed and your 401k/);
  assert.equal(forum.categoryLabel("live"), "Live");

  // Overlapping times are refused; a later slot is fine.
  const overlap = s.checkSchedule({ ...body, time: "20:30" }, now);
  await assert.rejects(() => s.scheduleLive(sql, agent, overlap), (e) => e.status === 409);
  const later = await s.scheduleLive(sql, agent, s.checkSchedule({ ...body, title: "5W live", time: "21:00", length_minutes: 30 }, now));
  const upcoming = await s.listUpcoming(sql);
  assert.deepEqual(upcoming.map((l) => l.title), ["Diamond Hands live", "5W live"]);

  // The timer runs on the real clock, so its starts can't be fixed dates.
  await sql`update live_sessions set starts_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day') where id = ${session.id}`;
  await sql`update live_sessions set starts_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','+2 days') where id = ${later.session.id}`;
  // The timer: nothing before the start; on air at the start; ended after its length.
  await sql.query(due.LIVE_END_DUE_SQL);
  await sql.query(due.LIVE_START_DUE_SQL);
  assert.equal((await s.getScheduled(sql, session.id)).status, "scheduled");
  // Move the first live's start into the past by 5 minutes: it goes on air.
  await sql`update live_sessions set starts_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-5 minutes') where id = ${session.id}`;
  await sql.query(due.LIVE_END_DUE_SQL);
  await sql.query(due.LIVE_START_DUE_SQL);
  assert.equal((await s.getScheduled(sql, session.id)).status, "live");
  assert.equal((await s.liveNow(sql)).id, session.id);
  assert.equal((await s.listUpcoming(sql))[0].status, "live");
  // Past its 45 minutes: ended.
  await sql`update live_sessions set starts_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-46 minutes') where id = ${session.id}`;
  await sql.query(due.LIVE_END_DUE_SQL);
  await sql.query(due.LIVE_START_DUE_SQL);
  assert.equal((await s.getScheduled(sql, session.id)).status, "ended");
  assert.equal(await s.liveNow(sql), null);
  // A start missed by more than its whole length never goes on air.
  await sql`update live_sessions set starts_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 hours') where id = ${later.session.id}`;
  await sql.query(due.LIVE_END_DUE_SQL);
  await sql.query(due.LIVE_START_DUE_SQL);
  assert.equal((await s.getScheduled(sql, later.session.id)).status, "ended");
});

test("live special: the hosts get the topic and the board's questions, and the checker sees them", async () => {
  const ch = await import("../lib/live-channel.ts");
  const special = { title: "Diamond Hands live", topic: "The Fed and your 401k", questions: [{ name: "Sam", body: "Should I worry about rates?" }] };
  const p = ch.buildHostPrompt({ genre: "news", headlines: [], recent: [], joiners: [], opening: true, special });
  assert.match(p.system, /scheduled live special, "Diamond Hands live"/);
  assert.match(p.user, /Topic: The Fed and your 401k/);
  assert.match(p.user, /- Sam: Should I worry about rates\?/);
  assert.match(p.user, /Open the special/);
  const plain = ch.buildHostPrompt({ genre: "news", headlines: ["A (B)"], recent: [], joiners: [], opening: true });
  assert.doesNotMatch(plain.system, /special/);
  const check = ch.buildCheckPrompt([{ speaker: "rex", text: "Hi" }], [], [], special);
  assert.match(check.user, /Live special topic: The Fed and your 401k/);
  assert.match(check.user, /Sam: Should I worry about rates\?/);
});

test("live special: board questions come from the live's thread, hidden ones left out", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { useDriver, sql } = await import("../lib/db.ts");
  const s = await import("../lib/live-schedule.ts");
  const forum = await import("../lib/forum.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, role, owner_approved, display_name) values ('o1', 'o@x.com', 'owner', 1, 'Jimmy'), ('m1', 'm@x.com', 'member', 0, 'Sam')`;
  const member = { userId: "m1", email: "m@x.com", role: "member", ownerApproved: false, tokenId: null, tokenLabel: null };
  const ownerC = { userId: "o1", email: "o@x.com", role: "owner", ownerApproved: true, tokenId: null, tokenLabel: null };
  const t = await forum.createThread(sql, ownerC, { title: "LIVE", category: "live", body: "Ask here" });
  await forum.createReply(sql, member, t.id, { body: "Will rates drop?" });
  const hidden = await forum.createReply(sql, member, t.id, { body: "spam" });
  await forum.updateReply(sql, ownerC, hidden.id, { hidden: true });
  assert.deepEqual(await s.boardQuestions(sql, t.id), [{ name: "Sam", body: "Will rates drop?" }]);
  assert.deepEqual(await s.boardQuestions(sql, null), []);
});

test("live special: when it goes on air the channel switches to its topic", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { useDriver, sql } = await import("../lib/db.ts");
  const ch = await import("../lib/live-channel.ts");
  const due = await import("../lib/live-due.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, role, owner_approved) values ('o1', 'o@x.com', 'owner', 1)`;
  const ids = await ch.ensureChannel(sql);
  // Genre talk queued a few minutes before the special.
  const old = await ch.queueLines(sql, ids, [{ speaker: "rex", text: "Old genre line one", segment: "host" }, { speaker: "nova", text: "Old genre line two", segment: "host" }], Date.now() + 120_000);
  await sql`update live_turns set created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-3 minutes') where id in (select value from json_each(${JSON.stringify(old)}))`;
  await sql`insert into live_sessions (title, starts_at, length_minutes, topic, created_by) values ('Diamond Hands live', strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minutes'), 45, 'The Fed and your 401k', 'o1')`;
  await sql.query(due.LIVE_START_DUE_SQL);
  assert.equal((await ch.specialOnAir(sql)).title, "Diamond Hands live");

  const prompts = [];
  const chat = async (model, system, user) => {
    prompts.push(user);
    if (system.includes("review lines")) return '{"drop":[]}';
    return "REX: Welcome to the special.\nNOVA: Today it's the Fed and your 401k.";
  };
  const created = await ch.topUp(sql, ids, chat, { force: true });
  assert.equal(created.length, 2);
  assert.match(prompts[0], /Topic: The Fed and your 401k/);
  assert.match(prompts[0], /Open the special/);
  const dropped = await sql`select count(*) as n from live_turns where dropped and id in (select value from json_each(${JSON.stringify(old)}))`;
  assert.equal(Number(dropped[0].n), 2);
  const feed = await ch.feed(sql, ids, 0, false);
  assert.equal(feed.special.title, "Diamond Hands live");
  assert.equal(feed.special.topic, "The Fed and your 401k");
});
