const { test } = require("node:test");
const assert = require("node:assert/strict");
const { addShow, finish, fresh } = require("./helpers/members.cjs");
const m = require("../lib/membership.ts");

const state = async (sql, user, now) => m.memberState(sql, user, await m.getMembershipConfig(), now);
const take = async (sql, user, show, over = {}) => m.takeEpisode(sql, await state(sql, user, over.now), { userId: user, showId: show, kind: "standard", minutes: 10, ...over });

test("the free episode comes back at midnight Eastern, winter and summer", () => {
  const at = (iso) => m.resetDay(new Date(iso), "America/New_York");
  assert.deepEqual(at("2026-12-31T04:59:00Z"), { day: "2026-12-30", endsAt: "2026-12-31T05:00:00.000Z" });
  assert.deepEqual(at("2026-12-31T05:00:00Z"), { day: "2026-12-31", endsAt: "2027-01-01T05:00:00.000Z" });
  assert.equal(at("2027-07-04T12:00:00Z").endsAt, "2027-07-05T04:00:00.000Z");
  // The clocks change on March 14: that day is 23 hours long.
  assert.deepEqual(at("2027-03-14T12:00:00Z"), { day: "2027-03-14", endsAt: "2027-03-15T04:00:00.000Z" });
});

test("a plan's month starts on the day it was bought, also after the 31st", () => {
  const month = (now) => m.premiumMonth("2026-08-31T10:00:00.000Z", new Date(now));
  assert.deepEqual(month("2026-09-10T00:00:00Z"), { from: "2026-08-31T10:00:00.000Z", to: "2026-09-30T10:00:00.000Z" });
  assert.deepEqual(month("2027-02-28T09:59:00Z"), { from: "2027-01-31T10:00:00.000Z", to: "2027-02-28T10:00:00.000Z" });
  assert.deepEqual(month("2027-02-28T10:00:00Z"), { from: "2027-02-28T10:00:00.000Z", to: "2027-03-31T10:00:00.000Z" });
});

test("one free episode a day for each show, on every plan, and it is back the next day", async () => {
  const sql = await fresh();
  await sql`update users set membership = 'network' where id = 'bo'`;
  for (const user of ["ann", "bo"]) {
    const [one, two] = [await addShow(user), await addShow(user)];
    const now = new Date("2026-12-30T20:00:00Z");
    const first = await take(sql, user, one, { now });
    await finish(first, "done", { model: "m" });
    assert.equal(await take(sql, user, one, { now }), null, "the same show has had its one");
    const seen = await state(sql, user, now);
    const refusal = m.refuseEpisode(seen, "standard", 10, one);
    assert.deepEqual([refusal.code, refusal.status, refusal.resets_at], ["standard_used", 429, "2026-12-31T05:00:00.000Z"]);
    assert.match(refusal.error, /for this show/);
    assert.equal(m.refuseEpisode(seen, "standard", 10, two), null);
    assert.ok(await take(sql, user, two, { now }), "the other show still has its own");
    assert.ok(await take(sql, user, one, { now: new Date("2026-12-31T05:00:01Z") }));
  }
});

test("deleting shows and making new ones never gives more than the plan's shows could make", async () => {
  const sql = await fresh();
  for (let i = 0; i < 3; i++) {
    const show = await addShow("ann");
    await finish(await take(sql, "ann", show), "done", { model: "m" });
    await sql`delete from shows where id = ${show}`;
  }
  const fourth = await addShow("ann");
  assert.equal(await take(sql, "ann", fourth), null);
  const refusal = m.refuseEpisode(await state(sql, "ann"), "standard", 10, fourth);
  assert.equal(refusal.code, "standard_used");
  assert.match(refusal.error, /all 3 free episodes/);
});

test("a schedule gives each show its own episode", async () => {
  const sql = await fresh();
  const [one, two] = [await addShow("ann"), await addShow("ann")];
  const run = async (id, show) => {
    await sql`insert into runs (id, show_id, status, scheduled_for) values (${id}, ${show}, 'running', ${id})`;
    return m.takeScheduled(sql, await state(sql, "ann"), { userId: "ann", showId: show, runId: id, minutes: 10 });
  };
  assert.deepEqual([await run("r1", one), await run("r2", two), await run("r3", one)], [true, true, false]);
});

test("two taps at the same moment get one episode", async () => {
  const sql = await fresh();
  const show = await addShow("ann");
  // Both saw that today's episode is still there.
  const seen = await state(sql, "ann");
  const ask = () => m.takeEpisode(sql, seen, { userId: "ann", showId: show, kind: "standard", minutes: 10 });
  const got = await Promise.all([ask(), ask()]);
  assert.equal(got.filter(Boolean).length, 1);
  assert.equal((await sql`select count(*) as n from runs`)[0].n, 1);
  assert.equal((await sql`select count(*) as n from generation_charges`)[0].n, 1);
});

test("an episode that was never written gives the day back; one that was written doesn't", async () => {
  const sql = await fresh();
  const show = await addShow("ann");
  const first = await take(sql, "ann", show);
  await finish(first, "failed");
  const second = await take(sql, "ann", show);
  assert.ok(second);
  await finish(second, "failed", { model: "z-ai/glm-5.3:free" });
  assert.equal(await take(sql, "ann", show), null);
  // Deleting the show doesn't hand it back either.
  await sql`delete from shows where id = ${show}`;
  assert.equal((await state(sql, "ann")).usage.standard, 1);
});

test("two cancelled free episodes a day are given back, not more", async () => {
  const sql = await fresh();
  const show = await addShow("ann");
  for (let i = 0; i < 3; i++) await finish(await take(sql, "ann", show), "cancelled");
  assert.equal(await take(sql, "ann", show), null);
});

test("starting over with another show still gives a cancelled episode back", async () => {
  const sql = await fresh();
  const show = await addShow("ann");
  await finish(await take(sql, "ann", show), "cancelled");
  await sql`delete from shows where id = ${show}`;
  assert.ok(await take(sql, "ann", await addShow("ann")));
});

test("premium: closed at first, then counted by the month, in episodes or in minutes", async () => {
  const sql = await fresh();
  await sql`update users set membership = 'creator', membership_since = '2026-12-05T00:00:00.000Z' where id = 'ann'`;
  const show = await addShow("ann");
  const now = new Date("2026-12-30T12:00:00Z");
  const refused = async (user = "ann", minutes = 10) => m.refuseEpisode(await state(sql, user, now), "premium", minutes)?.code;
  assert.equal(await refused(), "premium_closed");
  await m.saveMembershipConfig({ premiumOpen: true, plans: { creator: { premiumEpisodes: 2, premiumMinutes: 25 } } });
  assert.equal(await refused("bo"), "premium_plan");

  const premium = async () => {
    const id = await take(sql, "ann", show, { kind: "premium", now });
    if (id) await finish(id, "done", { model: "x" });
    return id;
  };
  assert.ok(await premium());
  assert.ok(await premium());
  assert.equal(await premium(), null);
  assert.equal(await refused(), "premium_used");
  assert.equal((await state(sql, "ann", now)).month.to, "2027-01-05T00:00:00.000Z");
  assert.equal((await state(sql, "ann", new Date("2027-01-05T00:00:01Z"))).usage.premium, 0);

  await m.saveMembershipConfig({ premiumUnit: "minutes" });
  assert.equal((await state(sql, "ann", now)).usage.premium, 20);
  assert.equal(await refused("ann", 6), "premium_used");
  assert.equal(await refused("ann", 5), undefined);
  // The free episode of the day is a separate thing.
  assert.equal((await state(sql, "ann", now)).usage.standard, 0);
});

test("a premium episode is given back only when it's cancelled right away", async () => {
  const sql = await fresh({ premiumOpen: true });
  await sql`update users set membership = 'creator' where id = 'ann'`;
  const show = await addShow("ann");
  const now = new Date("2026-12-30T12:00:00Z");
  const cancelled = async (at) => {
    const id = await take(sql, "ann", show, { kind: "premium", now });
    await finish(id, "cancelled", { at });
    return (await sql`select state from generation_use where run_id = ${id}`)[0].state;
  };
  assert.equal(await cancelled("2026-12-30T12:01:00.000Z"), "back");
  assert.equal(await cancelled("2026-12-30T12:05:00.000Z"), "used");
});

test("Network's cloned-voice minutes: counted by the month, two taps can't overspend, real length counts", async () => {
  const sql = await fresh({ premiumOpen: true, voicesOpen: true, plans: { network: { voiceMinutes: 60 } } });
  await sql`update users set membership = 'network', membership_since = '2026-12-05T00:00:00.000Z' where id = 'ann'`;
  const now = new Date("2026-12-30T12:00:00Z");
  const [one, two] = [await addShow("ann"), await addShow("ann")];
  const seen = await state(sql, "ann", now);
  const ask = (showId) => m.takeEpisode(sql, seen, { userId: "ann", showId, kind: "premium", minutes: 45, voiceMinutes: 45, now });
  const got = await Promise.all([ask(one), ask(two)]);
  assert.equal(got.filter(Boolean).length, 1);
  const refused = async (kind = "premium", minutes = 45) => m.refuseClone(await state(sql, "ann", now), kind, minutes)?.code;
  assert.equal(await refused(), "voice_used");
  assert.equal(await refused("premium", 15), undefined);
  assert.equal(await refused("standard", 15), "premium_voice");

  // It came out shorter, so more is left.
  const run = got.find(Boolean);
  const [{ show_id }] = await sql`select show_id from runs where id = ${run}`;
  await sql`insert into episodes (id, show_id, title, status, duration_seconds) values ('e1', ${show_id}, 'One', 'published', 1210)`;
  await sql`update runs set episode_id = 'e1', status = 'done', model = 'x' where id = ${run}`;
  assert.equal((await state(sql, "ann", now)).usage.voice, 21);
  assert.equal((await state(sql, "ann", new Date("2027-01-05T00:00:01Z"))).usage.voice, 0);
});

test("which plan: the bigger of what was bought and given, and old Glow members count as Creator", async () => {
  const sql = await fresh();
  const tier = async () => (await m.membershipOf(sql, "ann", true)).tier;
  assert.equal(await tier(), "listener");
  await sql`update users set is_subscriber = 1 where id = 'ann'`;
  assert.equal(await tier(), "creator");
  const soon = new Date(Date.now() + 864e5 * 20).toISOString();
  await sql`insert into stripe_subscriptions (subscription_id, user_id, customer_id, plan, tier, status, period_end, livemode) values ('s1', 'ann', 'c1', 'glow', 'producer', 'active', ${soon}, 1)`;
  assert.equal(await tier(), "producer");
  assert.equal((await m.membershipOf(sql, "ann", false)).tier, "creator", "a sandbox purchase isn't a live one");
  await sql`update users set membership = 'network' where id = 'ann'`;
  assert.equal(await tier(), "network");
  await sql`update users set membership = null`;
  await sql`update stripe_subscriptions set status = 'canceled'`;
  assert.equal(await tier(), "creator");
});

test("shows and lengths stop at the plan, and nobody loses what they had", async () => {
  const sql = await fresh();
  for (let i = 0; i < 2; i++) await addShow("ann");
  let now = await state(sql, "ann");
  assert.equal(m.refuseShow(now), null);
  assert.equal(m.refuseShow(now, 1).code, "shows", "the second of two made at once");
  const long = await addShow("ann", { minutes: 40 });
  now = await state(sql, "ann");
  assert.equal(m.refuseShow(now).status, 403);

  const member = { userId: "ann", isOwner: false };
  assert.equal((await m.showLengthRefusal(sql, member, 16)).code, "length");
  assert.equal(await m.showLengthRefusal(sql, member, 15), null);
  assert.equal(await m.showLengthRefusal(sql, member, 40, long), null, "an old long show can still be edited");
  assert.equal((await m.showLengthRefusal(sql, member, 41, long)).code, "length");
  assert.equal(await m.showLengthRefusal(sql, { userId: "boss", isOwner: true }, 120), null);
});

test("what a run may spend: nothing for a member's standard episode, no limits for NEON's own", async () => {
  const sql = await fresh({ premiumOpen: true });
  await sql`update users set membership = 'creator' where id = 'ann'`;
  const [mine, neons] = [await addShow("ann"), await addShow("boss")];
  const standard = await take(sql, "ann", mine);
  const spend = (show, run) => m.resourcesForRun(sql, show, run);
  assert.deepEqual([(await spend(mine, standard)).kind, (await spend(mine, standard)).maxMinutes], ["free", 30]);
  assert.equal((await spend(mine, "unknown")).kind, "free");
  assert.equal(await spend(neons, "any"), undefined);
  await finish(standard, "done", { model: "x" });
  await sql`update users set membership = 'network' where id = 'ann'`;
  const plain = await take(sql, "ann", mine, { kind: "premium" });
  await finish(plain, "done", { model: "x" });
  const premium = await take(sql, "ann", mine, { kind: "premium", voiceMinutes: 10 });
  const allowed = async (run) => { const got = await spend(mine, run); return [got.kind, got.clonedVoices]; };
  assert.deepEqual(await allowed(premium), ["premium", false], "voices are still closed");
  await m.saveMembershipConfig({ voicesOpen: true });
  assert.deepEqual(await allowed(premium), ["premium", true]);
  assert.deepEqual(await allowed(plain), ["premium", false], "no minutes were set aside for it");
  // Closing premium stops the spending at once, also for one already asked for.
  await m.saveMembershipConfig({ premiumOpen: false });
  assert.deepEqual(await allowed(premium), ["free", false]);
  // An owner tries a plan out: counted like a member's, so made like one.
  await m.saveMembershipConfig({ premiumOpen: true });
  await sql`insert into generation_charges (run_id, user_id, kind, day, minutes) values ('trial', 'boss', 'premium', '2026-12-31', 10)`;
  const trial = await spend(neons, "trial");
  assert.deepEqual([trial.kind, trial.clonedVoices, trial.credit], ["premium", false, null]);
  assert.equal(await spend(neons, "any"), undefined);
  await m.saveMembershipConfig({ live: false });
  assert.equal(await spend(mine, premium), undefined);
});

test("what an episode cost stays on the member's account after the show is gone", async () => {
  const sql = await fresh();
  const show = await addShow("ann");
  const run = await take(sql, "ann", show);
  await sql`insert into llm_calls (run_id, job, model, usd) values (${run}, 'script', 'a', 0.25), (${run}, 'research', 'a', 0.5)`;
  await sql`insert into llm_calls (run_id, job, model, characters) values (${run}, 'voice', 'elevenlabs', 900)`;
  await sql`delete from shows where id = ${show}`;
  const [cost] = await sql`select user_id, ai_usd, voice_characters from member_costs`;
  assert.deepEqual({ ...cost }, { user_id: "ann", ai_usd: 0.75, voice_characters: 900 });
});

test("removing the owner allowlist removes unlimited generation and NEON voice-key privileges", async () => {
  const sql = await fresh({ premiumOpen: true });
  const { showSubject, usesNeonVoiceKeys } = require("../lib/limits.ts");
  const show = await addShow("boss");
  assert.equal((await showSubject(sql, show)).isOwner, true);
  assert.equal(await usesNeonVoiceKeys(sql, "boss"), true);
  assert.equal(await m.resourcesForRun(sql, show, null), undefined);
  process.env.OWNER_EMAILS = "";
  assert.equal((await showSubject(sql, show)).isOwner, false);
  assert.equal(await usesNeonVoiceKeys(sql, "boss"), false);
  assert.equal((await m.resourcesForRun(sql, show, null)).kind, "free");
});
