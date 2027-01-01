// The pages that show the plans follow the switch.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fresh } = require("./helpers/members.cjs");
const m = require("../lib/membership.ts");
const { EPISODE_KINDS, kindsShare, planLines } = require("../lib/plan-words.ts");
const { planNameOf, signupOffer } = require("../lib/plan-view.ts");

test("the words for each plan, and what isn't open yet says so", async () => {
  await fresh();
  const words = async () => {
    const view = m.publicPlans(await m.getMembershipConfig());
    return view.plans.map((p) => planLines(view, p));
  };
  const before = await words();
  assert.deepEqual(before[0], ["3 shows", "1 standard episode a day for each show", "Up to 15 minutes an episode"]);
  assert.equal(before[1].at(-1), "10 premium episodes a month (coming soon)");
  assert.equal(before[3].at(-1), "600 cloned voice minutes a month (coming soon)");
  const share = async () => kindsShare(m.publicPlans(await m.getMembershipConfig()));
  assert.match(await share(), /same free voices for now/);
  await m.saveMembershipConfig({ premiumOpen: true, voicesOpen: true });
  assert.match(await share(), /can use cloned voices/);
  const after = await words();
  assert.deepEqual([after[1].at(-1), after[3].at(-1)], ["10 premium episodes a month", "600 cloned voice minutes a month"]);
});

test("sign-up and the profile say what is true today", async () => {
  const sql = await fresh();
  await sql`update users set is_subscriber = 1, plus_source = 'admin' where id = 'bo'`;
  const on = await signupOffer();
  assert.equal(on.premium, EPISODE_KINDS.premium);
  assert.equal(on.free, "Free accounts get 3 shows and 1 episode a day for each show.");
  assert.deepEqual(on.plans.map((p) => p.name), ["Listener, free", "Creator, $4.99/mo", "Producer, $9.99/mo", "Network, $19.99/mo"]);
  assert.deepEqual(await planNameOf(sql, "ann"), { name: "Listener", free: true });
  assert.deepEqual(await planNameOf(sql, "bo"), { name: "Creator", free: false }, "the old Glow account");
  await m.saveMembershipConfig({ live: false });
  const off = await signupOffer();
  assert.equal(off.free, "Free accounts get 1 show and 3 episodes a month.");
  assert.equal(off.soon, true);
  assert.deepEqual(off.plans, on.plans, "the same four plans, before and after");
  assert.deepEqual(await planNameOf(sql, "bo"), { name: "NEON Glow", free: false });
});

test("on sale: the plans that are sold, and Network stays coming soon", async () => {
  await fresh();
  const selling = async () => m.publicPlans(await m.getMembershipConfig()).plans.map((p) => p.on_sale);
  assert.deepEqual(await selling(), [false, false, false, false]);
  await m.saveMembershipConfig({ onSale: true, premiumOpen: true });
  assert.deepEqual(await selling(), [false, true, true, false]);
  assert.deepEqual((await signupOffer()).plans.map((p) => p.lines.match(/coming soon/g)?.length ?? 0), [0, 0, 0, 1]);
  await m.saveMembershipConfig({ live: false });
  assert.deepEqual(await selling(), [false, false, false, false]);
});

test("the longest episode for someone's plan; none for NEON's owners or while the memberships are off", async () => {
  const sql = await fresh();
  assert.equal(await m.longestEpisode(sql, { userId: "ann", isOwner: false }), 15);
  assert.equal(await m.longestEpisode(sql, { userId: "boss", isOwner: true }), undefined);
  await m.saveMembershipConfig({ live: false });
  assert.equal(await m.longestEpisode(sql, { userId: "ann", isOwner: false }), undefined);
});
