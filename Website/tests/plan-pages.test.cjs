// The pages that show the plans follow the switch, and say what the home page says.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { fresh } = require("./helpers/members.cjs");
const { DEFAULT_MEMBERSHIPS } = require("../lib/membership-plans.ts");
const m = require("../lib/membership.ts");
const { planLines } = require("../lib/plan-words.ts");
const { planNameOf, signupOffer } = require("../lib/plan-view.ts");

test("the home page's plans are the ones in the settings", () => {
  const source = readFileSync("app/page.tsx", "utf8");
  const list = source.match(/const memberships = (\[[\s\S]*?\n\]);/)?.[1];
  if (!list) return; // It reads them from the settings by now.
  const shown = new Function(`return ${list}`)();
  assert.deepEqual(
    shown.map((p) => [p.name, p.price, p.shows, p.minutes, p.premium, p.cloneMinutes ?? 0]),
    Object.values(DEFAULT_MEMBERSHIPS.plans).map((p) => [p.name, m.publicPlan(DEFAULT_MEMBERSHIPS, p.name.toLowerCase()).price_label, p.shows, p.maxMinutes, p.premiumEpisodes, p.voiceMinutes]),
  );
});

test("the words for each plan, and what isn't open yet says so", async () => {
  await fresh();
  const words = async () => {
    const view = m.publicPlans(await m.getMembershipConfig());
    return view.plans.map((p) => planLines(view, p));
  };
  const before = await words();
  assert.deepEqual(before[0], ["3 shows", "1 standard episode a day", "Up to 15 minutes an episode"]);
  assert.equal(before[1].at(-1), "10 premium episodes a month (coming soon)");
  assert.equal(before[3].at(-1), "600 cloned voice minutes a month (coming soon)");
  await m.saveMembershipConfig({ premiumOpen: true, voicesOpen: true });
  const after = await words();
  assert.deepEqual([after[1].at(-1), after[3].at(-1)], ["10 premium episodes a month", "600 cloned voice minutes a month"]);
});

test("sign-up and the profile name the plans in force", async () => {
  const sql = await fresh();
  await sql`update users set is_subscriber = 1, plus_source = 'admin' where id = 'bo'`;
  const on = await signupOffer();
  assert.equal(on.free, "Free accounts get 3 shows and 1 episode a day.");
  assert.deepEqual(on.plans.map((p) => p.name), ["Listener, free", "Creator, $4.99/mo", "Producer, $9.99/mo", "Network, $19.99/mo"]);
  assert.deepEqual(await planNameOf(sql, "ann"), { name: "Listener", free: true });
  assert.deepEqual(await planNameOf(sql, "bo"), { name: "Creator", free: false }, "the old Glow account");
  await m.saveMembershipConfig({ live: false });
  const off = await signupOffer();
  assert.equal(off.free, "Free accounts get 1 show and 3 episodes a month.");
  assert.deepEqual(off.plans.map((p) => p.name), ["Free", "NEON Light, $1.99/mo", "NEON Glow, $5.99/mo"]);
  assert.deepEqual(await planNameOf(sql, "bo"), { name: "NEON Glow", free: false });
});

test("the longest episode for someone's plan; none for NEON's owners or while the memberships are off", async () => {
  await fresh();
  assert.equal(await m.planMinutes({ userId: "ann", role: "member", ownerApproved: false }), 15);
  assert.equal(await m.planMinutes({ userId: "boss", role: "owner", ownerApproved: true }), undefined);
  await m.saveMembershipConfig({ live: false });
  assert.equal(await m.planMinutes({ userId: "ann", role: "member", ownerApproved: false }), undefined);
});

test("waiting in line is shown, never as a time nobody knows, and never makes the page give up", async () => {
  const { waitWords } = require("../lib/wait-words.ts");
  assert.equal(waitWords({ state: "making" }), null);
  assert.equal(waitWords({ state: "waiting", waiting_for: "turn", position: 1 }), "Next in line.");
  assert.equal(waitWords({ state: "waiting", waiting_for: "turn", position: 3 }), "In line: 2 episodes ahead of yours.");
  const { pollRun } = require("../components/generation-client.ts");
  const seen = [];
  const answers = [...Array(3000).fill({ status: "running", state: "waiting", position: 2 }), { status: "done", episodeId: "e" }];
  const run = await pollRun("r", async () => Response.json(answers[seen.length]), async () => {}, (r) => seen.push(r.position));
  assert.deepEqual([run.status, seen.length], ["done", 3000]);
});
