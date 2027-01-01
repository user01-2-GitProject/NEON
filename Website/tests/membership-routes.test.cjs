// The answers in docs/MEMBERSHIP-CONTRACT.md, from the real routes on a real database.
const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

let caller;
let owner = null;
const jobs = [];
mock.module("../lib/require-caller.ts", { namedExports: { requireCaller: async () => caller } });
mock.module("../lib/token-owner.ts", { namedExports: { ownerId: async () => owner } });
mock.module("../lib/jobs.ts", { namedExports: { enqueueJob: async (job) => void jobs.push(job) } });
mock.module("../lib/run-job.ts", { namedExports: { runJob: async () => {} } });
mock.module("../lib/reap-runs.ts", { namedExports: { reapStuckRuns: async () => {} } });
mock.module("../lib/storage.ts", { namedExports: { getStorage: () => ({ deletePieces: async () => {} }) } });
mock.module("../sentry.server.config.ts", { namedExports: { captureServerException: (err) => { throw err; } } });

const { addShow, finish, fresh } = require("./helpers/members.cjs");
const { saveMembershipConfig } = require("../lib/membership.ts");
const member = (userId) => ({ userId, role: "member", ownerApproved: false });
const params = (id) => ({ params: Promise.resolve({ id }) });
const read = async (res) => ({ status: res.status, ...(await res.json()) });
const call = async (file, method, path, { id, body } = {}) => {
  const route = require(file);
  const req = new Request(`https://neon.test${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return read(await route[method](req, id && params(id)));
};
const generate = (show, body) => call("../app/api/shows/[id]/generate/route.ts", "POST", "/", { id: show, body });
const watch = (run) => call("../app/api/runs/[id]/route.ts", "GET", "/", { id: run });
const cancel = (run) => call("../app/api/runs/[id]/cancel/route.ts", "POST", "/", { id: run });
const me = (show) => call("../app/api/me/membership/route.ts", "GET", show ? `/?show=${show}` : "/");

test("Create next episode: made at once when there's room, in line when there isn't, once a day", async () => {
  const sql = await fresh({ freeAtOnce: 1 });
  jobs.length = 0;
  const [anns, second, bos] = [await addShow("ann"), await addShow("ann"), await addShow("bo")];

  caller = member("ann");
  const first = await generate(anns);
  assert.deepEqual([first.status, first.kind, first.state, first.position], [202, "standard", "making", null]);
  assert.deepEqual(jobs.map((j) => [j.kind, j.runId, j.finishAudio]), [["generate", first.runId, true]]);
  const again = await generate(anns);
  assert.deepEqual([again.runId, again.already], [first.runId, true]);
  assert.equal((await generate(second, { kind: "premium" })).code, "premium_closed");
  assert.equal((await generate(second, { kind: "gold" })).status, 400);

  caller = member("bo");
  const waiting = await generate(bos);
  assert.deepEqual([waiting.state, waiting.position], ["waiting", 1]);
  assert.equal(jobs.length, 1);
  // Pages from before memberships only know "running", and must keep watching.
  const seen = await watch(waiting.runId);
  assert.deepEqual([seen.status, seen.state, seen.kind, seen.position, seen.waiting_for], ["running", "waiting", "standard", 1, "turn"]);

  const mine = await me(bos);
  assert.deepEqual([mine.live, mine.plan.id, mine.standard.allowed, mine.standard.used, mine.standard.left], [true, "listener", 1, 1, 0]);
  assert.deepEqual([mine.shows.allowed, mine.shows.used, mine.shows.left, mine.max_minutes], [3, 1, 2, 15]);
  assert.deepEqual(mine.making.map((r) => [r.run_id, r.state, r.position]), [[waiting.runId, "waiting", 1]]);

  assert.equal((await cancel(waiting.runId)).cancelled, true);
  const after = await me(bos);
  assert.deepEqual([after.standard.left, after.making], [1, []]);
  // A show that had its free episode today waits for tomorrow; the other one has its own.
  await sql`update runs set status = 'done', model = 'm' where id = ${first.runId}`;
  caller = member("ann");
  const refused = await generate(anns, { kind: "standard" });
  assert.deepEqual([refused.status, refused.code], [429, "standard_used"]);
  assert.ok(refused.error && refused.resets_at);
  assert.equal((await me(anns)).standard.left, 0);
  assert.equal((await me(second)).standard.left, 1);
  assert.equal((await generate(second, { kind: "standard" })).status, 202);
  await sql`update runs set status = 'running' where id = ${first.runId}`;
  caller = member("bo");
  // Someone else's run can't be seen or stopped.
  assert.equal((await cancel(first.runId)).status, 404);
  assert.equal((await sql`select status from runs where id = ${first.runId}`)[0].status, "running");
});

test("a premium episode starts at once, and a show with another voice says what to do", async () => {
  const sql = await fresh({ premiumOpen: true });
  await sql`update users set membership = 'creator' where id = 'ann'`;
  jobs.length = 0;
  caller = member("ann");
  const [plain, paid, cloned] = [await addShow("ann"), await addShow("ann", { voice: "elevenlabs:abc" }), await addShow("ann", { hosts: [{ name: "Cleo", voice: "clone:abc" }] })];
  for (const kind of ["standard", "premium"]) {
    const no = await generate(paid, { kind });
    assert.deepEqual([no.status, no.code], [409, "premium_voice"]);
    assert.match((await generate(cloned, { kind })).error, /aren't open yet/);
  }
  const yes = await generate(plain, { kind: "premium" });
  assert.deepEqual([yes.status, yes.kind, yes.state], [202, "premium", "making"]);
  assert.deepEqual(jobs.map((j) => j.runId), [yes.runId]);
  assert.equal((await watch(yes.runId)).kind, "premium");
  const mine = await me(plain);
  assert.deepEqual([mine.premium.allowed, mine.premium.used, mine.premium.left, mine.standard.left], [10, 1, 9, 1]);

  await saveMembershipConfig({ voicesOpen: true });
  assert.match((await generate(cloned, { kind: "premium" })).error, /Creator doesn't come with cloned voices/);
  await sql`update users set membership = 'network' where id = 'ann'`;
  assert.match((await generate(cloned)).error, /Make this one premium/);
  assert.equal((await generate(cloned, { kind: "premium" })).status, 202);
  const { voice } = await me();
  assert.deepEqual([voice.open, voice.allowed, voice.used, voice.left], [true, 600, 10, 590]);
});

test("NEON's own team has no limits", async () => {
  await fresh();
  caller = { userId: "boss", role: "owner", ownerApproved: true };
  const mine = await me();
  assert.deepEqual([mine.unlimited, mine.standard.left, mine.shows.allowed, mine.max_minutes], [true, null, null, null]);
  const show = await addShow("boss");
  const made = await generate(show);
  assert.equal(made.status, 202);
  assert.equal("position" in made, false, "the way it always was");
});

test("anyone sees the plans; only an owner sees or changes the settings", async () => {
  await fresh();
  const route = "../app/api/memberships/route.ts";
  owner = null;
  const open = await call(route, "GET", "/api/memberships");
  assert.deepEqual(open.plans.map((p) => [p.id, p.price_label]), [["listener", "Free"], ["creator", "$4.99"], ["producer", "$9.99"], ["network", "$19.99"]]);
  assert.equal(JSON.stringify(open).includes("free_requests") || JSON.stringify(open).includes("freeModels"), false);
  assert.equal((await call(route, "GET", "/api/memberships?settings=1")).status, 403);
  assert.equal((await call(route, "PUT", "/api/memberships", { body: { live: false } })).status, 403);
  assert.equal((await call("../app/api/memberships/costs/route.ts", "GET", "/x")).status, 403);

  owner = "boss";
  assert.equal((await call(route, "PUT", "/api/memberships", { body: { plans: { creator: { cents: -1 } } } })).status, 400);
  assert.equal((await call(route, "PUT", "/api/memberships", { body: { plans: { creator: { cents: 599 } } } })).settings.plans.creator.cents, 599);
  assert.equal((await call(route, "GET", "/api/memberships")).plans[1].price_label, "$5.99");
  owner = null;
});

test("an owner sees what each member's episodes cost in a month", async () => {
  const sql = await fresh();
  await sql`insert into generation_charges (run_id, user_id, kind, day, minutes, created_at) values ('r1', 'ann', 'premium', '2026-12-30', 10, '2026-12-30T12:00:00.000Z'), ('r2', 'ann', 'standard', '2026-11-30', 10, '2026-11-30T12:00:00.000Z')`;
  await sql`insert into llm_calls (run_id, job, model, usd) values ('r1', 'script', 'a', 0.5), ('r2', 'script', 'a', 3)`;
  owner = "boss";
  const costs = await call("../app/api/memberships/costs/route.ts", "GET", "/x?month=2026-12");
  assert.deepEqual(costs.members, [{ user_id: "ann", email: "ann@example.com", standard: 0, premium: 1, ai_usd: 0.5, voice_characters: 0 }]);
  assert.equal((await call("../app/api/memberships/costs/route.ts", "GET", "/x?month=dec")).status, 400);
  owner = null;
});

test("the checkout sells Creator and Producer at the price shown, and refuses Network", async (t) => {
  await fresh();
  caller = { ...member("ann"), email: "ann@example.com", tokenId: null };
  Object.assign(process.env, { STRIPE_SECRET_KEY: "sk_live_x", STRIPE_WEBHOOK_SECRET: "whsec_x" });
  t.after(() => { delete process.env.STRIPE_SECRET_KEY; delete process.env.STRIPE_WEBHOOK_SECRET; });
  const prices = { neon_creator_monthly: 499, neon_producer_monthly: 999, neon_network_monthly: 1999 };
  const sold = [];
  t.mock.method(global, "fetch", async (url, init) => {
    const { pathname, searchParams } = new URL(url);
    const key = searchParams.get("lookup_keys[0]");
    if (pathname === "/v1/prices") return Response.json({ data: [{ id: `price_${key}`, product: key.replace("_monthly", ""), unit_amount: prices[key], currency: "usd" }] });
    if (pathname === "/v1/customers") return Response.json({ id: "cus_1" });
    if (init.method === "GET") return Response.json({ data: [] });
    sold.push(new URLSearchParams(init.body).get("line_items[0][price]"));
    return Response.json({ url: "https://checkout.stripe.com/c/1" });
  });
  const buy = (plan) => call("../app/api/billing/stripe/checkout/route.ts", "POST", "/", { body: { plan } });
  assert.equal((await buy("creator")).status, 503, "nothing is sold before the switch");
  await saveMembershipConfig({ onSale: true });
  assert.deepEqual([(await buy("creator")).url, (await buy("producer")).url], ["https://checkout.stripe.com/c/1", "https://checkout.stripe.com/c/1"]);
  const no = await buy("network");
  assert.deepEqual([no.status, no.error], [503, "Network isn't on sale yet."]);
  assert.equal((await buy("glow")).status, 503);
  assert.deepEqual(sold, ["price_neon_creator_monthly", "price_neon_producer_monthly"]);
});
