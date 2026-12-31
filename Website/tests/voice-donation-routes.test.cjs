// The routes and the door of voice donations: not there on the live website,
// only for the right person, and never for another website or an app key.
const { test, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const pieces = new Map();
let jar = {};
let host = "preview.example.dev";
let session = null;
const of = (job) => pieces.get(job) ?? pieces.set(job, new Map()).get(job);
mock.module("next/headers", { namedExports: { cookies: async () => ({ get: (k) => (jar[k] ? { value: jar[k] } : undefined) }), headers: async () => new Headers({ host }) } });
mock.module("../auth.ts", { namedExports: { auth: async () => session } });
mock.module("@opennextjs/cloudflare", { namedExports: { getCloudflareContext: async () => ({ env: ears }) } });
mock.module("../sentry.server.config.ts", { namedExports: { captureServerException: () => {} } });
mock.module("../lib/voice-donation-again.ts", { namedExports: { readAgain: async () => {} } });
mock.module("../lib/run-job.ts", { namedExports: { carryOn: async () => {} } });
mock.module("../lib/storage.ts", { namedExports: { getStorage: () => ({
  putPiece: async (j, n, b) => void of(j).set(n, b), getPiece: async (j, n) => of(j).get(n) ?? null, listPieces: async (j) => [...of(j)].map(([name, b]) => ({ name, size: b.length })),
  deletePiece: async (j, n) => void of(j).delete(n), deletePieces: async (j) => void pieces.delete(j), delete: async () => {},
}) } });

const { fresh, addShow } = require("./helpers/members.cjs");
const { tokenHash } = require("../lib/api-tokens.ts");
const { agreementText } = require("../lib/voice-donation-words.ts");
const { toWav, RATE } = require("../lib/voice-donation-wav.ts");
const main = require("../app/api/voice-donations/route.ts");
const line = require("../app/api/voice-donations/line/route.ts");
const sound = require("../app/api/voice-donations/sound/[id]/route.ts");
const door = require("../app/api/voice-donations/try/route.ts");

const URL_ = "https://preview.example.dev/api/voice-donations";
const post = (body, headers = {}) => main.POST(new Request(URL_, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }));
const hear = (id, what) => sound.GET(new Request(`${URL_}/sound/${id}?of=${what}`), { params: Promise.resolve({ id }) });
const talk = toWav(Int16Array.from({ length: RATE * 4 }, (_, i) => 9000 * Math.max(0, Math.sin(i / 2600)) * Math.sin(i / 20)));
const say = (n, headers = {}) => line.POST(new Request(`${URL_}/line?n=${n}`, { method: "POST", headers: { "content-type": "audio/wav", ...headers }, body: talk }));
const yes = { action: "sign", wording: agreementText([]), about_me: true, agree: true, state: "Ohio", name: "Margaret Doe", limits: [] };
const KEY = "ab".repeat(24);
let ears = {};

let sql;
beforeEach(async () => {
  sql = await fresh({ live: false, machineShows: ["all"] });
  pieces.clear();
  jar = {};
  ears = {};
  host = "preview.example.dev";
  session = null;
  process.env.VOICE_DONATIONS = "test";
  await sql`insert into users (id, email, role, owner_approved) values ('donation-test', 'donation-test@example.com', 'member', 0)`;
  await sql`insert into app_settings (key, value) values ('donation_test_key:donation-test', ${await tokenHash(KEY)}), ('donation_test_key:boss', ${await tokenHash("cd".repeat(24))})`;
});
const all = () => [main.GET(new Request(URL_)), post(yes), post({ action: "report", id: "a", reason: "mine" }), say(0), hear("a".repeat(32), "copy"), door.GET(new Request(`${URL_}/try?key=${KEY}`))];
const statuses = async (answers) => (await Promise.all(answers)).map((r) => r.status);

test("switched off, or on the live address, none of it is there", async () => {
  jar.neon_donation_test = KEY;
  delete process.env.VOICE_DONATIONS;
  assert.deepEqual(await statuses(all()), Array(6).fill(404));
  const clip = require("../app/api/machine/clips/[id]/route.ts");
  assert.equal((await clip.POST(new Request("https://preview.example.dev/x", { method: "POST" }), { params: Promise.resolve({ id: "a".repeat(32) }) })).status, 404);
  process.env.VOICE_DONATIONS = "test";
  for (host of ["needlesslyengineeredonlinenetwork.com", "www.NeedlesslyEngineeredOnlineNetwork.com:443"]) assert.deepEqual(await statuses(all()), Array(6).fill(404));
});

test("a test link lets one browser in, and only for a made-up member", async () => {
  assert.deepEqual(await statuses([main.GET(new Request(URL_)), post(yes), say(0), hear("a".repeat(32), "copy"), post({ action: "report", id: "a", reason: "mine" })]), [401, 401, 401, 401, 401]);
  assert.equal((await door.GET(new Request(`${URL_}/try?key=${"00".repeat(24)}`))).status, 404);
  assert.equal((await door.GET(new Request(`${URL_}/try?key=${"cd".repeat(24)}`))).status, 404, "never as a real person");
  const inside = await door.GET(new Request(`${URL_}/try?key=${KEY}`));
  assert.equal(inside.status, 303);
  assert.equal(inside.headers.get("location"), "/voices/donate");
  assert.match(inside.headers.get("set-cookie"), /neon_donation_test=.*HttpOnly/i);
  assert.match(inside.headers.get("set-cookie"), /Secure/i);
  jar.neon_donation_test = KEY;
  assert.deepEqual(await (await main.GET(new Request(URL_))).json(), { test: true, voice: null });
  // A signed-in person is nobody here: only the link counts.
  jar = {};
  session = { user: { email: "ann@example.com" } };
  assert.equal((await main.GET(new Request(URL_))).status, 401);
});

test("another website can't make someone's browser do any of it", async () => {
  jar.neon_donation_test = KEY;
  for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) {
    assert.equal((await post(yes, { "content-type": type })).status, 415);
    assert.equal((await post({ action: "report", id: "a", reason: "mine" }, { "content-type": type })).status, 415);
    assert.equal((await say(0, { "content-type": type })).status, 415);
  }
});

test("switched on: signed-in people, each with their own voice, and no app keys", async () => {
  process.env.VOICE_DONATIONS = "on";
  assert.equal((await post(yes, { authorization: `Bearer npt_${"a".repeat(64)}` })).status, 401);
  session = { user: { email: "ann@example.com" } };
  assert.equal((await post(yes)).status, 200);
  for (let n = 0; n < 4; n++) assert.equal((await say(n)).status, 200);
  const { voice } = await (await post({ action: "copy" })).json();
  assert.deepEqual([voice.status, voice.copy], ["recording", "off"]);
  assert.equal((await post({ action: "give", credit: "Marge", stand_in: "woman" })).status, 409, "not without having heard the copy");
  assert.equal((await hear(voice.id, "recording")).status, 200);

  session = { user: { email: "bo@example.com" } };
  assert.equal((await (await main.GET(new Request(URL_))).json()).voice, null, "bo sees nothing of ann's");
  assert.deepEqual(await statuses([hear(voice.id, "recording"), hear(voice.id, "copy")]), [404, 404]);
  assert.equal((await post({ action: "take_back", id: voice.id })).status, 404);
  assert.equal((await post({ action: "check", id: voice.id, does: "let_in" })).status, 403);

  // Given, checked by NEON and in the library: members hear the copy, never the recording.
  await sql`update voice_donations set status = 'waiting', credit = 'Marge'`;
  of(`donation-${voice.id}`).set(`${(await sql`select copy_piece from voice_donations`)[0].copy_piece}_1_pocket`, new Uint8Array(3));
  session = { user: { email: "boss@example.com" } };
  process.env.OWNER_EMAILS = "boss@example.com";
  assert.equal((await hear(voice.id, "recording")).status, 200, "NEON listens before letting it in");
  assert.equal((await post({ action: "check", id: voice.id, does: "let_in" })).status, 200);
  assert.equal((await post({ action: "check", id: voice.id, does: "let_in" })).status, 409);
  session = { user: { email: "bo@example.com" } };
  const copy = await hear(voice.id, "copy");
  assert.deepEqual([copy.status, copy.headers.get("cache-control")], [200, "private, no-store"]);
  assert.equal((await hear(voice.id, "recording")).status, 404);

  // Only on a show of your own.
  const [mine, other] = [await addShow("bo"), await addShow("ann")];
  assert.equal((await post({ action: "use", id: voice.id, show: other, host: 0 })).status, 404);
  assert.equal((await post({ action: "use", id: voice.id, show: mine, host: 0 })).status, 200);

  session = { user: { email: "ann@example.com" } };
  const { voice: back } = await (await post({ action: "take_back" })).json();
  assert.equal(back.status, "taken_back");
  assert.equal(of(`donation-${voice.id}`).size, 0);
  assert.match((await sql`select voice_id from shows where id = ${mine}`)[0].voice_id, /^edge:/);
  session = { user: { email: "bo@example.com" } };
  assert.equal((await hear(voice.id, "copy")).status, 404);
});

test("one tester never hears or handles another's voice", async () => {
  await sql`insert into users (id, email) values ('donation-test-2', 't2@example.com')`;
  await sql`insert into app_settings (key, value) values ('donation_test_key:donation-test-2', ${await tokenHash("ef".repeat(24))})`;
  jar.neon_donation_test = KEY;
  await post(yes);
  for (let n = 0; n < 4; n++) await say(n);
  await post({ action: "copy" });
  const { voice } = await (await post({ action: "give", credit: "Marge", stand_in: "woman" })).json();
  assert.equal(voice.status, "waiting", "a test copy may go on without a machine");
  jar.neon_donation_test = "ef".repeat(24);
  assert.equal((await hear(voice.id, "recording")).status, 404);
  for (const does of ["let_in", "stop", "end"]) assert.equal((await post({ action: "check", id: voice.id, does })).status, 404);
  await sql`update voice_donations set status = 'in_use'`;
  assert.equal((await hear(voice.id, "copy")).status, 404);
  assert.equal((await post({ action: "use", id: voice.id, show: await addShow("donation-test-2"), host: 0 })).status, 409);
  assert.equal((await post({ action: "report", id: voice.id, reason: "mine" })).status, 404);
  await sql`update voice_donations set status = 'waiting'`;
  jar.neon_donation_test = KEY;
  assert.equal((await hear(voice.id, "recording")).status, 200);
  assert.equal((await post({ action: "check", id: voice.id, does: "let_in" })).status, 200);
  assert.equal((await post({ action: "check", id: voice.id, does: "end" })).status, 200);
});

test("on its way out: nothing new, and everyone can still take theirs back", async () => {
  process.env.VOICE_DONATIONS = "on";
  session = { user: { email: "ann@example.com" } };
  await post(yes);
  process.env.VOICE_DONATIONS = "closing";
  assert.equal((await post({ action: "copy" })).status, 403);
  assert.equal((await say(0)).status, 403);
  assert.equal((await post({ action: "take_back" })).status, 200);
  assert.equal((await post(yes)).status, 403);
});

test("a test copy's made-up hum isn't checked for words, and a member can't ask to skip the check", async () => {
  ears = { AI: { run: async () => ({ text: "something else entirely" }) } };
  const hum = () => line.POST(new Request(`${URL_}/line?n=0&sound=test`, { method: "POST", headers: { "content-type": "audio/wav" }, body: talk }));
  jar.neon_donation_test = KEY;
  await post(yes);
  assert.equal((await say(0)).status, 422);
  assert.equal((await hum()).status, 200);
  process.env.VOICE_DONATIONS = "on";
  session = { user: { email: "ann@example.com" } };
  await post(yes);
  assert.equal((await hum()).status, 422);
});

test("switched off: nothing a visitor can reach names it, and the live settings don't switch it on", () => {
  const read = (f) => require("node:fs").readFileSync(require("node:path").join(__dirname, "..", f), "utf8");
  for (const page of ["donate", "donated", "check"]) {
    const code = read(`app/voices/${page}/page.tsx`);
    assert.ok(!/export const metadata\b/.test(code) && /await donationsAre\(\)\) \? \{ title/.test(code), page);
    assert.match(code, /notFound\(\)/);
  }
  const [live, previews] = read("wrangler.jsonc").split('"previews"');
  assert.ok(!live.includes('"VOICE_DONATIONS"'));
  assert.match(previews, /"VOICE_DONATIONS": "test"/);
});
