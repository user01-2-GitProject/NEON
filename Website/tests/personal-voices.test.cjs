const { test } = require("node:test");
const assert = require("node:assert/strict");

test("synthesis checks billing before contacting paid providers, including site defaults", async (t) => {
  const { sql, useDriver } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  const { synthesize } = require("../lib/tts.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users(id,is_lights,is_subscriber) values ('free',0,0),('lights',1,0),('glow',0,1)`;
  await sql`insert into app_settings(key,value) values ('tts_provider','assemblyai'),
    ('assemblyai_api_key','test-network'),('fish_api_key','test-site-fish'),('fish_byok_required','0')`;
  const calls = [];
  t.mock.method(global, "fetch", async (_, opts) => {
    calls.push(opts.headers.Authorization);
    return new Response(new Uint8Array(4096));
  });
  const speak = (userId, id) => synthesize("Good morning.", id, null, { userId });
  // Free: every paid voice is locked. Lights-list voices say Lights, the rest Glow.
  for (const id of ["onyx", "assemblyai:aai-kyla"]) await assert.rejects(speak("free", id), /NEON Lights/);
  for (const id of ["elevenlabs:test", "fish:sample", "unknown", "assemblyai:aai-arno"]) {
    await assert.rejects(speak("free", id), /NEON Glow/);
  }
  // Lights: only voices on the Lights list.
  for (const id of ["elevenlabs:test", "fish:sample", "unknown", "assemblyai:aai-arno"]) {
    await assert.rejects(speak("lights", id), /NEON Glow/);
  }
  assert.deepEqual(calls, []);
  await speak("lights", "assemblyai:aai-kyla");
  assert.deepEqual(calls, ["test-network"]);
  calls.length = 0;
  await sql`insert into app_settings(key,value) values ('fish_api_key:free','test-personal')`;
  await speak("free", "fish:sample");
  await speak("glow", "assemblyai:aai-kyla");
  await speak("glow", "fish:sample");
  assert.deepEqual(calls, ["Bearer test-personal", "test-network", "Bearer test-site-fish"]);
});

test("personal keys stay scoped and take priority without retrying against NEON", async (t) => {
  const { sql, useDriver } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  const { synthesize } = require("../lib/tts.ts");
  const { personalVoiceKey, saveVoiceKey, voiceKeyStatus } = require("../lib/personal-voice-keys.ts");
  const old = process.env.LIVE_KEY_SECRET;
  t.after(() => {
    if (old === undefined) delete process.env.LIVE_KEY_SECRET;
    else process.env.LIVE_KEY_SECRET = old;
  });
  process.env.LIVE_KEY_SECRET = "temporary-provider-secret-for-unit-test";
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users(id,is_subscriber) values ('free',0),('glow',1)`;
  await sql`insert into app_settings(key,value) values ('assemblyai_api_key','network-test')`;
  const calls = [];
  t.mock.method(global, "fetch", async (_, opts) => {
    const key = opts.headers.Authorization || opts.headers["xi-api-key"];
    calls.push(key);
    return key === "invalid-test" ? new Response("denied", {status:401}) : new Response(new Uint8Array(4096));
  });
  const speak = (userId, voice) => synthesize("Hello.", voice, null, { userId });
  for (const [provider, voice, prefix] of [
    ["openai","onyx","Bearer "], ["assemblyai","assemblyai:aai-kyla",""],
    ["elevenlabs","elevenlabs:sample",""], ["fish","fish:sample","Bearer "]
  ]) {
    const key = "personal-test-" + provider;
    await saveVoiceKey("free", provider, key);
    assert.equal((await voiceKeyStatus("free")).saved[provider], true);
    assert.equal(await personalVoiceKey("glow", provider), null);
    assert.equal(JSON.stringify(await sql`select value from app_settings`).includes(key), false);
    await speak("free", voice);
    assert.equal(calls.at(-1), prefix + key);
    await saveVoiceKey("free", provider, null);
    await assert.rejects(speak("free", voice), /NEON (Lights|Glow)/);
  }
  await saveVoiceKey("glow","assemblyai","invalid-test");
  await assert.rejects(speak("glow","assemblyai:aai-kyla"));
  assert.deepEqual(calls.slice(4), ["invalid-test"]);
  await saveVoiceKey("glow","assemblyai",null);
  await speak("glow","assemblyai:aai-kyla");
  assert.equal(calls.at(-1), "network-test");
});

test("personal key route requires a secure signed-in session and never returns keys", async (t) => {
  const ts = require("typescript");
  const { sql, useDriver } = require("../lib/db.ts");
  useDriver(require("../lib/db-sqlite.ts").createSqliteClient(":memory:"));
  const old = process.env.LIVE_KEY_SECRET;
  t.after(() => {
    if (old === undefined) delete process.env.LIVE_KEY_SECRET;
    else process.env.LIVE_KEY_SECRET = old;
  });
  process.env.LIVE_KEY_SECRET = "secret-for-route-test-not-for-production";
  let caller = null;
  const deps = {
    "@/auth": {auth: async () => caller},
    "@/lib/current-user": {currentCaller: async ({session}) => session},
    "@/lib/db": {sql},
    "@/lib/personal-voice-keys": require("../lib/personal-voice-keys.ts"),
  };
  const code = ts.transpileModule(require("node:fs").readFileSync("app/api/me/voice-keys/route.ts","utf8"),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const route = {};
  new Function("require","exports",code)(name => deps[name], route);
  const url = "https://test.example/api/me/voice-keys";
  const save = (key, origin = "https://test.example", target = url) => route.PUT(new Request(target, {
    method:"PUT", headers:{"Content-Type":"application/json",origin},
    body:JSON.stringify({provider:"assemblyai",key,userId:"other"})
  }));
  assert.equal((await save("dummy-personal-key")).status,401);
  caller = {userId:"member"};
  assert.equal((await save("dummy-personal-key","https://other.example")).status,403);
  assert.equal((await save("dummy-personal-key","http://test.example",url.replace("https","http"))).status,403);
  assert.equal((await save(" ")).status,400);
  const response = await save("dummy-personal-key");
  assert.equal(response.status,200);
  assert.ok(!(await response.text()).includes("dummy-personal-key"));
  const saved = async () => (await (await route.GET(new Request(url))).json()).saved.assemblyai;
  assert.equal(await saved(),true);
  caller = {userId:"other"};
  assert.equal(await saved(),false);
  caller = {userId:"member"};
  assert.equal((await save(null)).status,200);
  assert.equal(await saved(),false);
});

test("pasted provider code becomes a saved key and a voice, read as text and never run", async (t) => {
  const { parseVoiceCode } = require("../lib/personal-voice-keys.ts");
  const aai = `import { AssemblyAI } from 'assemblyai'
const client = new AssemblyAI({ apiKey: 'test-aai-key-123', ttsBaseUrl: 'https://tts.us.assemblyai.com' })
await client.tts.synthesize({ text: "Hi", voice_id: 'aai-montgomery', language: 'english' })`;
  assert.deepEqual(parseVoiceCode(aai), { provider: "assemblyai", key: "test-aai-key-123", voice: "aai-montgomery" });
  const oai = `import OpenAI from "openai"; const openai = new OpenAI({ apiKey: "sk-test-abcdefgh" });
await openai.audio.speech.create({ model: "gpt-4o-mini-tts", voice: { id: "voice_abc123" }, input: "Hi" });`;
  assert.deepEqual(parseVoiceCode(oai), { provider: "openai", key: "sk-test-abcdefgh", voice: "voice_abc123" });
  assert.match(parseVoiceCode(aai.replace("tts.us", "tts.eu")).error, /US zone/);
  assert.match(parseVoiceCode("console.log(1)").error, /provider/);

  const { sql, useDriver } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  const { synthesize } = require("../lib/tts.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users(id,is_lights,is_subscriber) values ('glow',0,1)`;
  await sql`insert into app_settings(key,value) values ('openai_tts_api_key','test-site-openai')`;
  const bodies = [];
  t.mock.method(global, "fetch", async (_, opts) => {
    bodies.push(JSON.parse(opts.body));
    return new Response(new Uint8Array(4096));
  });
  await synthesize("Good morning.", "openai:voice_abc123", null, { userId: "glow" });
  assert.deepEqual(bodies[0].voice, { id: "voice_abc123" });
});
