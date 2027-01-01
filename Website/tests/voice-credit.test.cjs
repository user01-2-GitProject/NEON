// Prepaid voice credit: nobody can owe money, and nobody pays twice
// (docs/MEMBERSHIP-CONTRACT.md, sections 9 and 11).
const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

process.env.STRIPE_SECRET_KEY = "rk_live_x";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
process.env.FISH_API_KEY = "neon-fish-key";
let caller = null;
const jobs = [];
const pieces = new Map();
mock.module("../auth.ts", { namedExports: { auth: async () => (caller ? { user: { email: caller.email } } : null) } });
mock.module("../lib/require-caller.ts", { namedExports: { requireCaller: async () => caller } });
mock.module("../lib/jobs.ts", { namedExports: { enqueueJob: async (job) => void jobs.push(job) } });
mock.module("../lib/run-job.ts", { namedExports: { runJob: async () => {} } });
mock.module("../lib/reap-runs.ts", { namedExports: { reapStuckRuns: async () => {} } });
mock.module("../lib/audio-tools.ts", { namedExports: { audioTools: async () => null } });
mock.module("../lib/neon-plug.ts", { namedExports: { loadPlugs: async () => ({}), plugTag: () => null } });
mock.module("../lib/storage.ts", { namedExports: { getStorage: () => ({
  url: (id) => `/api/episodes/${id}/audio`,
  listPieces: async (job) => [...(pieces.get(job) ?? new Map())].map(([name, bytes]) => ({ name, size: bytes.length })),
  putPiece: async (job, name, bytes) => { if (!pieces.has(job)) pieces.set(job, new Map()); pieces.get(job).set(name, bytes); },
  getPiece: async (job, name) => pieces.get(job)?.get(name) ?? null,
  putChunks: async (_id, chunks) => { for await (const _ of chunks); },
  deletePieces: async (job) => void pieces.delete(job),
}) } });
mock.module("../sentry.server.config.ts", { namedExports: { captureServerException: () => {} } });

const { addShow, fresh } = require("./helpers/members.cjs");
const { saveMembershipConfig } = require("../lib/membership.ts");
const c = require("../lib/voice-credit.ts");
const s = require("../lib/voice-credit-stripe.ts");
const { cloneRenderStep } = require("../lib/clone-render.ts");

const FISH = { own: true, company: true, listMicros: 15, priceMicros: 30, referralUrl: "" };
const OPEN = { creditOpen: true, voiceServices: { fish: { priceMicros: 30 } } };
const CENT = c.MICROS_PER_CENT;
let n = 0;
const topUp = (sql, user, cents, live = 1) =>
  sql`insert into voice_credit (id, user_id, kind, micros, payment, livemode, month) values (${`t${++n}`}, ${user}, 'topup', ${cents * CENT}, ${`pi_${n}`}, ${live}, ${c.creditMonth()})`;
const who = (over = {}) => ({ userId: "ann", runId: "r1", capMicros: 1e9, ...over });
const read = (sql, text, over, work = async () => "audio") => c.paidWithCredit(sql, who(over), "fish", FISH, true, text, text, work);
const left = async (sql) => (await c.creditState(sql, "ann")).balance;

test("each piece is paid before it is read: credit, monthly limit and agreed price all hold", async () => {
  const sql = await fresh();
  const text = "a".repeat(1000); // 3 cents
  await assert.rejects(read(sql, text), /credit ran out/);
  await topUp(sql, "ann", 10);
  await topUp(sql, "ann", 500, 0); // Stripe's test cards buy nothing here.
  await assert.rejects(read(sql, text), /monthly|limit/, "no limit set: nothing can be spent");
  await c.setCreditLimit(sql, "ann", 5);
  let asked = 0;
  assert.equal(await read(sql, text, {}, async () => { asked++; return "audio"; }), "audio");
  assert.equal(await left(sql), 7 * CENT);
  await assert.rejects(read(sql, "b".repeat(1000), {}, async () => { asked++; }), /limit was reached/);
  assert.equal(asked, 1, "nothing was asked of the service without being paid for");
  await c.setCreditLimit(sql, "ann", 1000);
  await assert.rejects(read(sql, "b".repeat(1000), { capMicros: 4 * CENT }), /longer than the price you agreed/);
  await read(sql, "b".repeat(1000));
  await read(sql, "c".repeat(1000));
  await assert.rejects(read(sql, "d".repeat(1000)), /credit ran out/);
  assert.equal(await left(sql), 1 * CENT);
  // Fish charges by the byte: an é is two.
  await assert.rejects(read(sql, "é".repeat(200)), /ran out/);
  await read(sql, "e".repeat(200));
});

test("pieces read at the same moment can't spend more than there is", async () => {
  const sql = await fresh();
  await topUp(sql, "ann", 10);
  await c.setCreditLimit(sql, "ann", 1000);
  const got = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => read(sql, `${i}`.repeat(1000), { runId: `r${i}` })));
  assert.equal(got.filter((g) => g.status === "fulfilled").length, 3);
  assert.equal(await left(sql), 1 * CENT);
});

test("a piece that wasn't read is given back, and one tried again is paid for once", async () => {
  const sql = await fresh();
  await topUp(sql, "ann", 10);
  await c.setCreditLimit(sql, "ann", 4);
  const text = "a".repeat(1000);
  await assert.rejects(read(sql, text, {}, async () => { throw new Error("service down"); }), /service down/);
  assert.deepEqual([await left(sql), (await c.creditState(sql, "ann")).spentThisMonth], [10 * CENT, 0]);
  await read(sql, text);
  // The audio got lost on its way to storage: the same piece again.
  await read(sql, text);
  assert.equal(await left(sql), 7 * CENT);
  await assert.rejects(read(sql, text, {}, async () => { throw new Error("down again"); }), /down again/);
  assert.equal(await left(sql), 10 * CENT);
  await read(sql, text);
  assert.equal(await left(sql), 7 * CENT);
});

test("a service that isn't sold any more is never used on NEON's key", async () => {
  const sql = await fresh();
  await topUp(sql, "ann", 100);
  await c.setCreditLimit(sql, "ann", 100);
  for (const [rules, open] of [[{ ...FISH, company: false }, true], [{ ...FISH, priceMicros: 0 }, true], [FISH, false]]) {
    await assert.rejects(c.paidWithCredit(sql, who(), "fish", rules, open, "Hello", "1", async () => assert.fail("asked")), /isn't sold/);
  }
});

// ---------- From the button to the finished episode ----------

const member = { userId: "ann", email: "ann@example.com", role: "member", ownerApproved: false, tokenId: null };
const call = async (file, method, { id, body } = {}) => {
  const res = await require(file)[method](new Request("https://neon.test/x", { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), { params: Promise.resolve({ id }) });
  return { status: res.status, ...(await res.json()) };
};
const generate = (id, body) => call("../app/api/shows/[id]/generate/route.ts", "POST", { id, body });
const resume = (id, body) => call("../app/api/runs/[id]/resume/route.ts", "POST", { id, body });

async function record(sql, runId, script) {
  await sql`insert into episodes (id, show_id, title, script) select ${`ep-${runId}`}, show_id, 'One', ${script} from runs where id = ${runId}`;
  await sql`update runs set episode_id = ${`ep-${runId}`}, status = 'done', model = 'x', fact_check = '{}' where id = ${runId}`;
  const { startCloneRender } = require("../lib/clone-render.ts");
  jobs.length = 0;
  await startCloneRender(`ep-${runId}`, runId);
  return drain();
}
async function drain() {
  let error = null;
  while (jobs.length) {
    const job = jobs.shift();
    if (job.kind === "audio") await cloneRenderStep(job.episodeId, job.runId, undefined, { tries: job.tries }).catch((err) => { error = err.message; });
  }
  return error;
}

test("the price comes first, then the yes; a recording that stops for credit can be finished", async (t) => {
  const sql = await fresh(OPEN);
  caller = member;
  const heard = [];
  let answers = 2; // then the service is down
  t.mock.method(global, "fetch", async (url, init) => { if (String(url).endsWith("/model/abc")) return Response.json({ visibility: "public" }); if (!answers--) return new Response("Account neon-main is out of credit", { status: 402 }); heard.push([String(url), init.headers.Authorization]); return new Response(new Uint8Array([0xff, 0xfb, 1, 1])); });
  const show = await addShow("ann", { voice: "fish:abc", minutes: 10 });

  const asked = await generate(show);
  // 10 minutes x 900 letters x 30 millionths = 27 cents; the most is a quarter more.
  assert.deepEqual([asked.status, asked.code, asked.quote], [402, "voice_credit", { about_cents: 27, most_cents: 34, to_spend_cents: 0, limit_set: false }]);
  assert.equal((await generate(show, { voice_credit_cents: 33 })).code, "voice_credit", "it costs more than they said yes to");
  assert.match((await generate(show, { voice_credit_cents: 41 })).error, /Set a monthly limit/);
  await c.setCreditLimit(sql, "ann", 1000);
  const poor = await generate(show, { voice_credit_cents: 41 });
  assert.deepEqual([poor.status, poor.code], [402, "credit_low"]);
  assert.equal((await sql`select 1 from runs`).length, 0, "nothing was started or used up");
  await topUp(sql, "ann", 34);
  const made = await generate(show, { voice_credit_cents: 41 });
  assert.equal(made.status, 202);

  // It came out far longer than agreed: it stops before the first piece.
  const long = "This is one sentence of the show. ".repeat(400).trim(); // 13,599 letters, 41 cents
  assert.match(await record(sql, made.runId, long), /longer than the price you agreed.*Nothing was spent/);
  assert.equal(heard.length, 0);
  assert.equal(await left(sql), 34 * CENT);
  const seen = await call("../app/api/runs/[id]/route.ts", "GET", { id: made.runId });
  assert.deepEqual([seen.state, seen.can_resume], ["failed", true]);

  const price = await resume(made.runId);
  assert.deepEqual([price.status, price.code, price.quote.most_cents, price.quote.to_spend_cents], [402, "voice_credit", 41, 34]);
  assert.equal((await resume(made.runId, { voice_credit_cents: 40 })).code, "voice_credit");
  assert.equal((await resume(made.runId, { voice_credit_cents: 41 })).code, "credit_low");
  await topUp(sql, "ann", 20);
  caller = { ...member, userId: "bo" };
  assert.equal((await resume(made.runId, { voice_credit_cents: 41 })).status, 404, "someone else's episode");
  caller = member;
  assert.equal((await resume(made.runId, { voice_credit_cents: 41 })).status, 202);
  // Two pieces are read, then the service goes down for good, and a week later the audio so far is cleaned up.
  const job = jobs.shift();
  await cloneRenderStep(job.episodeId, job.runId);
  assert.equal(heard.length, 2);
  jobs.length = 0;
  answers = 0;
  await assert.rejects(cloneRenderStep(job.episodeId, job.runId, undefined, { tries: 9 }));
  assert.equal((await sql`select error from runs where id = ${made.runId}`)[0].error, "Fish Audio failed (402). Try again in a few minutes.", "nothing about NEON's account");
  const paid = 54 * CENT - (await left(sql));
  assert.ok(paid > 0);
  pieces.clear();
  answers = -1;
  await sql`update users set voice_limit_cents = 0`;
  const rest = await resume(made.runId);
  assert.equal(rest.quote?.most_cents ?? 0, Math.ceil((13_599 * 30 - paid) / CENT), "what was paid for isn't asked for again");
  await c.setCreditLimit(sql, "ann", 1000);
  assert.equal((await resume(made.runId, { voice_credit_cents: 41 })).status, 202);
  assert.equal(await drain(), null);
  assert.ok(heard.length > 0 && heard.every(([url, key]) => url.startsWith("https://api.fish.audio/") && key === "Bearer neon-fish-key"));
  const [episode] = await sql`select audio_url from episodes where id = ${`ep-${made.runId}`}`;
  assert.ok(episode.audio_url);
  const spent = 54 * CENT - (await left(sql));
  assert.ok(spent > 40 * CENT && spent <= 41 * CENT, `spent ${spent}`);
  assert.equal((await resume(made.runId, { voice_credit_cents: 41 })).status, 404, "it's finished");

  const mine = await call("../app/api/me/voice-credit/route.ts", "GET");
  assert.equal(mine.history.filter((h) => h.what === "voice").length, 1, "one line for the episode, not one for each piece");
});

test("with a key of their own nothing is paid, and nobody else pays", async (t) => {
  process.env.LIVE_KEY_SECRET = "a-secret-only-for-these-tests-0123456789";
  const sql = await fresh(OPEN);
  caller = member;
  await topUp(sql, "ann", 500);
  await c.setCreditLimit(sql, "ann", 1000);
  await require("../lib/personal-voice-keys.ts").saveVoiceKey("ann", "fish", "anns-own-fish-key");
  const heard = [];
  t.mock.method(global, "fetch", async (_url, init) => { heard.push(init.headers.Authorization); return new Response(new Uint8Array([0xff, 0xfb, 1, 1])); });
  const made = await generate(await addShow("ann", { voice: "fish:abc" }));
  assert.equal(made.status, 202);
  assert.equal(await record(sql, made.runId, "Hello there. This is short."), null);
  assert.deepEqual([...new Set(heard)], ["Bearer anns-own-fish-key"]);
  assert.equal(await left(sql), 500 * CENT);
});

test("a schedule never spends credit", async () => {
  const sql = await fresh(OPEN);
  await topUp(sql, "ann", 500);
  await c.setCreditLimit(sql, "ann", 1000);
  const show = await addShow("ann", { voice: "fish:abc" });
  const { resourcesForRun } = require("../lib/membership.ts");
  assert.equal((await resourcesForRun(sql, show, "a-scheduled-run")).credit, null);
});

test("only voices everyone can have are read on NEON's key", async (t) => {
  const sql = await fresh(OPEN);
  await topUp(sql, "ann", 500);
  await c.setCreditLimit(sql, "ann", 1000);
  const { withResources, FREE_RESOURCES } = require("../lib/resources.ts");
  const { synthesize } = require("../lib/tts.ts");
  const spoken = [];
  t.mock.method(global, "fetch", async (url) => {
    if (String(url).includes("/model/")) return String(url).endsWith("open1") ? Response.json({ visibility: "public" }) : Response.json({ visibility: "private" });
    spoken.push(String(url));
    return new Response(new Uint8Array([0xff, 0xfb, 1, 1]));
  });
  const speak = (voice, userId = "ann") => withResources({ ...FREE_RESOURCES, credit: who() }, () => synthesize("Hello there.", voice, null, { userId }));
  await speak("fish:open1");
  for (const voice of ["fish:neons-own", "fish:../model", "assemblyai:not-in-the-list", "elevenlabs:../sound-generation#"]) await assert.rejects(speak(voice), /can't be paid with voice credit/);
  assert.equal(spoken.length, 1);
  // The account went while the episode was being read: nothing paid any more.
  await assert.rejects(withResources(FREE_RESOURCES, () => synthesize("Hello there.", "fish:open1", null, { userId: null })), /needs your own key/);
});

test("a queue message that comes twice reads and pays once, and steps in if the first one died", async (t) => {
  const sql = await fresh(OPEN);
  caller = member;
  await topUp(sql, "ann", 500);
  await c.setCreditLimit(sql, "ann", 1000);
  let heard = 0;
  t.mock.method(global, "fetch", async (url) => {
    if (String(url).includes("/model/")) return Response.json({ visibility: "public" });
    heard++;
    await new Promise((done) => setTimeout(done, 20));
    return new Response(new Uint8Array([0xff, 0xfb, 1, 1]));
  });
  const { runId } = await generate(await addShow("ann", { voice: "fish:abc" }), { voice_credit_cents: 34 });
  await sql`insert into episodes (id, show_id, title, script) select 'twice', show_id, 'One', 'Hello there. This is short.' from runs where id = ${runId}`;
  await sql`update runs set episode_id = 'twice', status = 'running', tts_provider = 'queued', model = 'x', fact_check = '{}', heartbeat_at = '2026-12-30T00:00:00.000Z' where id = ${runId}`;
  jobs.length = 0;
  await Promise.all([cloneRenderStep("twice", runId), cloneRenderStep("twice", runId)]);
  assert.equal(heard, 1);
  assert.equal(500 * CENT - (await left(sql)), 27 * 30);
  assert.equal(jobs.length, 1, "the second one looks again later");

  // The first died half way, and nothing has happened since.
  const { seen } = jobs[0];
  assert.equal(seen, "2026-12-30T00:00:00.000Z");
  await sql`update episodes set audio_url = null, status = 'draft' where id = 'twice'`;
  await sql`update runs set status = 'running', recorder = 'gone', recorder_until = '2026-12-30T00:16:00.000Z', heartbeat_at = ${seen} where id = ${runId}`;
  assert.equal((await cloneRenderStep("twice", runId, undefined, { seen: "2026-12-29T00:00:00.000Z" })).stopped, true, "somebody got further: this one isn't needed");
  assert.equal((await cloneRenderStep("twice", runId, undefined, { seen })).complete, true);
  assert.equal(500 * CENT - (await left(sql)), 27 * 30, "and the piece isn't paid for again");
});

test("deleting the account stops its episodes, so nobody makes them at NEON's cost", async () => {
  const sql = await fresh(OPEN);
  caller = member;
  await topUp(sql, "ann", 500);
  await c.setCreditLimit(sql, "ann", 1000);
  const show = await addShow("ann", { voice: "fish:abc" });
  const { runId } = await generate(show, { voice_credit_cents: 34 });
  // Another one's script is written, and waits to be checked and read.
  const written = await addShow("ann", { voice: "fish:abc" });
  await sql`insert into episodes (id, show_id, title, script) values ('waits', ${written}, 'One', 'Hello.')`;
  await sql`insert into runs (id, show_id, episode_id, status, model) values ('checked', ${written}, 'waits', 'done', 'x')`;
  await require("../lib/account.ts").deleteAccount(sql, "ann", "ann@example.com");
  assert.deepEqual((await sql`select status from runs where id in (${runId}, 'checked')`).map((r) => r.status), ["cancelled", "cancelled"]);
  const { resourcesForRun } = require("../lib/membership.ts");
  assert.equal((await resourcesForRun(sql, show, runId)).kind, "free", "even if one slipped through");
  assert.equal(await resourcesForRun(sql, show, null), undefined, "NEON's own shows have no owner on record");
});

// ---------- The menu ----------

test("the menu: own keys first, NEON's price only where it is sold, and a paid link says so", async () => {
  await fresh();
  caller = null;
  const menu = async () => Object.fromEntries((await call("../app/api/voice-services/route.ts", "GET")).services.map((x) => [x.id, x]));
  let m = await menu();
  assert.deepEqual(Object.keys(m), ["fish", "assemblyai", "elevenlabs", "clone"]);
  assert.ok(Object.values(m).every((x) => !x.neon_key.open && x.neon_key.cents_per_minute === null));
  assert.deepEqual([m.fish.own_key.open, m.fish.own_key.cents_per_minute, m.elevenlabs.own_key.open, m.clone.own_key], [true, 1.4, false, null]);
  assert.ok(m.fish.own_key.key_url.startsWith("https://fish.audio/") && m.fish.own_key.steps.length === 3);
  await saveMembershipConfig({ ...OPEN, voiceServices: { fish: { priceMicros: 30, referralUrl: "https://fish.audio/?ref=neon" } } });
  m = await menu();
  assert.deepEqual([m.fish.neon_key, m.fish.own_key_saves_percent], [{ open: true, cents_per_minute: 2.7, cents_per_1000_letters: 3 }, 50]);
  assert.deepEqual([m.fish.own_key.key_url, m.fish.own_key.disclosure], ["https://fish.audio/?ref=neon", "NEON earns money if you sign up through this link."]);
  assert.match((await saveMembershipConfig({ voiceServices: { fish: { priceMicros: 5 } } })).error, /less than NEON pays/);
  assert.match((await saveMembershipConfig({ voiceServices: { fish: { referralUrl: "javascript:alert(1)" } } })).error, /https/);
});

// ---------- Buying it ----------

const CFG = { secretKey: "rk_live_x", webhookSecret: "whsec_x", livemode: true };
function stripe(things) {
  const calls = [];
  return { calls, things, fetchFn: async (url, init = {}) => {
    const path = new URL(url).pathname.replace("/v1/", "");
    calls.push([init.method ?? "GET", path, new URLSearchParams(init.body)]);
    const thing = things[path];
    return thing ? new Response(JSON.stringify(thing)) : new Response(JSON.stringify({ error: { code: "resource_missing" } }), { status: 404 });
  } };
}
const paidSession = (over = {}) => ({ id: "cs_1", mode: "payment", livemode: true, payment_status: "paid", currency: "usd", amount_subtotal: 1000, customer: "cus_1", payment_intent: "pi_x", metadata: { neon_voice_credit: "1000" }, ...over });
const SESSION = { type: "checkout.session.completed", data: { object: { id: "cs_1", mode: "payment" } } };
const REFUND = { type: "charge.refunded", data: { object: { id: "ch_1", payment_intent: "pi_x" } } };
const DISPUTE = { type: "charge.dispute.created", data: { object: { id: "dp_1", payment_intent: "pi_x" } } };

test("a top-up counts once, for the person Stripe's customer belongs to, and only when it is really paid", async () => {
  const sql = await fresh();
  await sql`insert into stripe_customers (customer_id, user_id, livemode) values ('cus_1', 'ann', 1)`;
  const things = { "payment_intents/pi_x": { livemode: true, latest_charge: { amount: 1000, amount_refunded: 0, disputed: false } } };
  const net = stripe(things);
  const hear = () => s.syncCredit(sql, CFG, s.creditInEvent(SESSION), net);
  for (const wrong of [{ payment_status: "unpaid" }, { livemode: false }, { currency: "eur" }, { metadata: {} }, { metadata: { neon_voice_credit: "9000" } }, { mode: "subscription" }]) {
    things["checkout/sessions/cs_1"] = paidSession(wrong);
    await hear();
    assert.equal(await left(sql), 0, JSON.stringify(wrong));
  }
  things["checkout/sessions/cs_1"] = paidSession({ customer: "cus_other" });
  await assert.rejects(hear(), /doesn't know/, "paid, and nobody got it: somebody has to look");
  things["checkout/sessions/cs_1"] = paidSession();
  await Promise.all([hear(), hear()]);
  await hear();
  assert.equal(await left(sql), 1000 * CENT);
  assert.equal(s.creditInEvent({ type: "checkout.session.completed", data: { object: { id: "cs_2", mode: "subscription" } } }), null);
  assert.equal(s.creditInEvent({ type: "invoice.paid", data: { object: { id: "in_1" } } }), null);
});

test("refunds and disputes take the credit back once; a dispute NEON wins returns it", async () => {
  const sql = await fresh();
  await sql`insert into stripe_customers (customer_id, user_id, livemode) values ('cus_1', 'ann', 1)`;
  const charge = { amount: 1080, amount_refunded: 540, disputed: false }; // with sales tax
  const dispute = { status: "warning_needs_response" };
  const net = stripe({ "checkout/sessions/cs_1": paidSession(), "payment_intents/pi_x": { livemode: true, latest_charge: charge }, disputes: { data: [dispute] } });
  const hear = (event) => s.syncCredit(sql, CFG, s.creditInEvent(event), net);
  await hear(REFUND);
  assert.equal(await left(sql), 0, "not one of ours, or not here yet");
  await hear(SESSION);
  assert.equal(await left(sql), 500 * CENT, "it was refunded before the top-up arrived");
  await Promise.all([hear(REFUND), hear(REFUND)]);
  assert.equal(await left(sql), 500 * CENT);
  charge.disputed = true;
  await hear(DISPUTE);
  assert.equal(await left(sql), 500 * CENT, "only a question from the bank");
  dispute.status = "needs_response";
  await hear(DISPUTE);
  await hear(DISPUTE);
  await hear(REFUND);
  assert.equal(await left(sql), 0);
  dispute.status = "won";
  await hear(DISPUTE);
  assert.equal(await left(sql), 500 * CENT);
});

test("buying: a limit first, fixed amounts, never more than the most held, not with an app key", async (t) => {
  const sql = await fresh(OPEN);
  caller = member;
  const buy = (cents) => call("../app/api/billing/stripe/credit/route.ts", "POST", { body: { cents } });
  const limit = (cents) => call("../app/api/me/voice-credit/route.ts", "PUT", { body: { monthly_limit_cents: cents } });
  const sent = [];
  t.mock.method(global, "fetch", async (url, init) => { sent.push([String(url), new URLSearchParams(init.body)]); return new Response(JSON.stringify({ id: "cus_9", url: "https://checkout.stripe.com/c/9" })); });
  assert.equal((await buy(1000)).status, 409, "no limit yet");
  for (const bad of [-1, 1.5, "10", null, 1e9]) assert.equal((await limit(bad)).status, 400);
  const mine = await limit(2000);
  assert.deepEqual([mine.monthly_limit_cents, mine.balance_cents, mine.to_spend_cents], [2000, 0, 0]);
  assert.equal((await buy(1234)).status, 400);
  assert.equal((await buy("1000")).status, 400);
  assert.equal((await buy(1000)).url, "https://checkout.stripe.com/c/9");
  const [, form] = sent.at(-1);
  assert.deepEqual(["mode", "customer", "line_items[0][price_data][unit_amount]", "metadata[neon_voice_credit]"].map((k) => form.get(k)), ["payment", "cus_9", "1000", "1000"]);
  assert.equal(form.get("automatic_tax[enabled]"), "true");
  assert.equal(form.get("billing_address_collection"), "required");
  assert.equal(form.get("customer_update[address]"), "auto");
  assert.equal(form.get("discounts[0][coupon]"), null);
  await topUp(sql, "ann", 19_500);
  assert.equal((await buy(1000)).status, 409);
  caller = { ...member, tokenId: "tok" };
  assert.equal((await buy(500)).status, 403);
  assert.equal((await limit(9000)).status, 403);
  caller = member;
  await saveMembershipConfig({ creditOpen: false });
  assert.equal((await buy(500)).status, 503);
});
