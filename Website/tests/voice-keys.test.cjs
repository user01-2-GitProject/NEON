// Members' own voice keys: checked when added, sealed, never shown again, gone
// when deleted (docs/MEMBERSHIP-CONTRACT.md, section 10).
const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

process.env.LIVE_KEY_SECRET = "a-secret-only-for-these-tests-0123456789";
let session = null;
mock.module("../auth.ts", { namedExports: { auth: async () => session } });
const { fresh } = require("./helpers/members.cjs");
const { saveMembershipConfig } = require("../lib/membership.ts");
const keys = require("../lib/personal-voice-keys.ts");
const { getSettings } = require("../lib/settings.ts");
const { synthesize } = require("../lib/tts.ts");
const route = require("../app/api/me/voice-keys/route.ts");

const KEY = "fish-key-abcdefgh-0123456789";
const as = (name) => { session = { user: { email: `${name}@example.com` } }; };
const URL_ = "https://neon.test/api/me/voice-keys";
const put = (body, headers = {}, url = URL_) =>
  route.PUT(new Request(url, { method: "PUT", headers: { "content-type": "application/json", origin: "https://neon.test", ...headers }, body: JSON.stringify(body) }));
/** What the services answer when a key is checked, and what they were asked. */
function services(t, answer = () => new Response("{}")) {
  const asked = [];
  t.mock.method(global, "fetch", async (url, init) => { asked.push([String(url), init]); return answer(String(url), init); });
  return asked;
}
// Saving is limited to ten tries a minute: every test is somebody else.
let people = 0;
async function somebody(sql) {
  const name = `p${++people}`;
  await sql`insert into users (id, email, role, owner_approved) values (${name}, ${`${name}@example.com`}, 'member', 0)`;
  as(name);
  return name;
}

test("a key is checked, sealed and never shown again, and only its owner has it", async (t) => {
  const sql = await fresh();
  const who = await somebody(sql);
  const asked = services(t);
  const res = await put({ provider: "fish", key: KEY, userId: "bo" });
  const answer = await res.text();
  assert.equal(res.status, 200, answer);
  assert.equal(JSON.parse(answer).saved.fish, true);
  assert.ok(!answer.includes("abcd") && !answer.includes("6789"));
  assert.deepEqual([asked[0][0], asked[0][1].headers.Authorization], ["https://api.fish.audio/apikey/self", `Bearer ${KEY}`]);

  const rows = await sql`select * from member_voice_keys`;
  assert.deepEqual(rows.map((r) => [r.user_id, r.provider]), [[who, "fish"]]);
  assert.ok(!JSON.stringify(rows).includes(KEY));
  assert.equal(await keys.personalVoiceKey(who, "fish"), KEY);
  assert.equal(await keys.personalVoiceKey("bo", "fish"), null);
  // Someone who can write to the database still can't use another person's key.
  await sql`insert into member_voice_keys (user_id, provider, sealed) select 'bo', provider, sealed from member_voice_keys`;
  await assert.rejects(keys.personalVoiceKey("bo", "fish"));

  assert.equal((await put({ provider: "fish", key: null })).status, 200);
  assert.equal((await sql`select 1 from member_voice_keys where user_id = ${who}`).length, 0);
});

test("a wrong key is refused, and one that can't be checked isn't saved", async (t) => {
  const sql = await fresh();
  await somebody(sql);
  let reply = () => new Response(`Unknown key ${KEY}`, { status: 401 });
  services(t, () => reply());
  const bad = await put({ provider: "assemblyai", key: KEY });
  const words = await bad.text();
  assert.equal(bad.status, 400);
  assert.match(words, /AssemblyAI doesn't know that key/);
  assert.ok(!words.includes(KEY));
  for (const answer of [() => new Response("", { status: 500 }), () => new Response("", { status: 429 }), () => new Response("", { status: 302 }), () => { throw new Error(`no route, key ${KEY}`); }]) {
    reply = answer;
    const res = await put({ provider: "assemblyai", key: KEY });
    assert.equal(res.status, 502);
    assert.ok(!(await res.text()).includes(KEY));
  }
  assert.equal((await sql`select 1 from member_voice_keys`).length, 0);
});

test("a key that may only speak counts as a real one", async (t) => {
  const answers = { fish: 403, elevenlabs: 401 };
  services(t, (url) => (url.includes("fish") ? new Response("{}", { status: answers.fish, headers: { "content-type": "application/json" } }) : new Response(JSON.stringify({ detail: { status: "missing_permissions" } }), { status: 401 })));
  assert.equal(await keys.checkVoiceKey("fish", KEY), "good");
  assert.equal(await keys.checkVoiceKey("elevenlabs", KEY), "good");
});

test("only the website itself can save keys, for a signed-in person, and only so often", async (t) => {
  const sql = await fresh();
  const asked = services(t);
  session = null;
  assert.equal((await put({ provider: "fish", key: KEY })).status, 401);
  await somebody(sql);
  assert.equal((await put({ provider: "fish", key: KEY }, { origin: "https://other.test" })).status, 403);
  assert.equal((await put({ provider: "fish", key: KEY }, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await put({ provider: "fish", key: KEY }, {}, URL_.replace("https", "http"))).status, 403);
  assert.equal((await put({ provider: "fish", key: KEY }, { "content-type": "text/plain" })).status, 415);
  for (const body of [{ provider: "fish", key: " " }, { provider: "fish", key: "two words here" }, { provider: "nobody", key: KEY }, { provider: "fish" }, null]) {
    assert.equal((await put(body)).status, 400);
  }
  assert.equal(asked.length, 0);
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await put({ provider: "fish", key: KEY })).status);
  assert.deepEqual([codes[9], codes[10]], [200, 429]);
});

test("without the sealing secret nothing is saved, and nothing is sent out", async (t) => {
  const sql = await fresh();
  await somebody(sql);
  const asked = services(t);
  const secret = process.env.LIVE_KEY_SECRET;
  delete process.env.LIVE_KEY_SECRET;
  t.after(() => { process.env.LIVE_KEY_SECRET = secret; });
  assert.equal((await put({ provider: "fish", key: KEY })).status, 503);
  assert.equal(asked.length, 0);
});

test("a service that hasn't agreed to members' own keys takes none, and an old one isn't used", async (t) => {
  const sql = await fresh();
  const who = await somebody(sql);
  services(t);
  assert.equal((await put({ provider: "elevenlabs", key: KEY })).status, 409);
  await saveMembershipConfig({ voiceServices: { elevenlabs: { own: true } } });
  assert.equal((await put({ provider: "elevenlabs", key: KEY })).status, 200);
  const { resourcesForRun } = require("../lib/membership.ts");
  const { withResources } = require("../lib/resources.ts");
  const { addShow } = require("./helpers/members.cjs");
  const show = await addShow(who);
  const speak = async () => withResources(await resourcesForRun(sql, show, null), () => synthesize("Hello there.", "elevenlabs:abc", null, { userId: who }));
  global.fetch.mock.mockImplementation(async () => new Response(new Uint8Array(4096)));
  await speak();
  await saveMembershipConfig({ voiceServices: { elevenlabs: { own: false } } });
  await assert.rejects(speak(), /needs your own key/);
});

test("adding, naming and removing a voice leaves the keys alone", async (t) => {
  const sql = await fresh();
  const who = await somebody(sql);
  services(t);
  const code = `import { AssemblyAI } from 'assemblyai'\nnew AssemblyAI({ apiKey: '${KEY}' }).tts.synthesize({ voice_id: 'aai-one' })`;
  const added = await (await put({ code, name: "One" })).json();
  assert.deepEqual([added.saved.assemblyai, added.voices], [true, [{ id: "assemblyai:aai-one", label: "One" }]]);
  assert.equal((await put({ renameVoice: "assemblyai:aai-one", label: "Uno" })).status, 200);
  assert.deepEqual((await (await put({ removeVoice: "assemblyai:aai-one" })).json()).voices, []);
  assert.deepEqual((await sql`select provider from member_voice_keys where user_id = ${who}`).map((r) => r.provider), ["assemblyai"]);
  assert.equal((await sql`select 1 from app_settings where key like 'voice_%'`).length, 0);
});

test("a key never gets into an error, the site's settings or the nightly backup", async (t) => {
  const sql = await fresh({ voiceServices: { elevenlabs: { own: true } } });
  const who = await somebody(sql);
  services(t, () => new Response(`{"detail":"Bad key ${KEY} for sk-live-abcdef123456"}`, { status: 401 }));
  await keys.saveVoiceKey(who, "fish", KEY);
  await assert.rejects(synthesize("Hello.", "fish:abc", null, { userId: who }), (err) => err.message === "Fish Audio failed (401). Check your key and your credit with that service.");

  // Kept the old way, before keys had a table of their own.
  await sql`insert into app_settings (key, value) values (${`fish_api_key:bo`}, 'old-plain-key'), ('tts_provider', 'edge')`;
  assert.equal(await keys.personalVoiceKey("bo", "fish"), "old-plain-key");
  assert.deepEqual(Object.keys(await getSettings()).filter((k) => k.includes(":")), []);
  assert.equal((await getSettings()).tts_provider, "edge");
  await keys.saveVoiceKey("bo", "fish", null);
  assert.equal((await sql`select 1 from app_settings where key like 'fish_api_key%'`).length, 0);
  const worker = require("node:fs").readFileSync("worker.ts", "utf8");
  assert.match(worker, /where not \(key glob 'voice_openai:\*'.*fish_api_key:\*'\)/);
});

test("deleting the account deletes the keys", async (t) => {
  const sql = await fresh();
  const who = await somebody(sql);
  services(t);
  await keys.saveVoiceKey(who, "fish", KEY);
  const { deleteAccount } = require("../lib/account.ts");
  await deleteAccount(sql, who, `${who}@example.com`);
  assert.equal((await sql`select 1 from member_voice_keys`).length, 0);
});
