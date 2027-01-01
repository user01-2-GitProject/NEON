const { test } = require("node:test");
const assert = require("node:assert/strict");
process.env.OWNER_EMAILS = "owner@example.com";

test("synthesis checks billing before contacting paid providers, including site defaults", async (t) => {
  const { sql, useDriver } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  const { synthesize } = require("../lib/tts.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users(id,email,is_lights,is_subscriber,role,owner_approved) values ('free','free@example.com',0,0,'member',0),('lights','lights@example.com',1,0,'member',0),('glow','glow@example.com',0,1,'member',0),('owner','owner@example.com',0,0,'owner',1)`;
  await sql`insert into app_settings(key,value) values ('tts_provider','assemblyai'),
    ('assemblyai_api_key','test-network'),('fish_api_key','test-site-fish'),('fish_byok_required','0')`;
  const calls = [];
  t.mock.method(global, "fetch", async (_, opts) => {
    calls.push(opts.headers.Authorization);
    return new Response(new Uint8Array(4096));
  });
  const speak = (userId, id) => synthesize("Good morning.", id, null, { userId });
  // No plan speaks on NEON's keys: every paid voice needs the member's own.
  for (const user of ["free", "lights", "glow"]) {
    for (const id of ["onyx", "assemblyai:aai-kyla", "elevenlabs:test", "fish:sample", "unknown"]) {
      await assert.rejects(speak(user, id), /needs your own key/);
    }
  }
  assert.deepEqual(calls, []);
  await sql`insert into app_settings(key,value) values ('fish_api_key:free','test-personal')`;
  await speak("free", "fish:sample");
  await speak("owner", "assemblyai:aai-kyla");
  await speak("owner", "fish:sample");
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
  await sql`insert into users(id,email,role,owner_approved) values ('free','free@example.com','member',0),('glow','owner@example.com','owner',1)`;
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
    assert.equal(JSON.stringify(await sql`select * from member_voice_keys`).includes(key), false);
    await speak("free", voice);
    assert.equal(calls.at(-1), prefix + key);
    await saveVoiceKey("free", provider, null);
    await assert.rejects(speak("free", voice), /needs your own key/);
  }
  await saveVoiceKey("glow","assemblyai","invalid-test");
  await assert.rejects(speak("glow","assemblyai:aai-kyla"));
  assert.deepEqual(calls.slice(4), ["invalid-test"]);
  await saveVoiceKey("glow","assemblyai",null);
  await speak("glow","assemblyai:aai-kyla");
  assert.equal(calls.at(-1), "network-test");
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
  await sql`insert into users(id,email,role,owner_approved) values ('glow','owner@example.com','owner',1)`;
  await sql`insert into app_settings(key,value) values ('openai_tts_api_key','test-site-openai')`;
  const bodies = [];
  t.mock.method(global, "fetch", async (_, opts) => {
    bodies.push(JSON.parse(opts.body));
    return new Response(new Uint8Array(4096));
  });
  await synthesize("Good morning.", "openai:voice_abc123", null, { userId: "glow" });
  assert.deepEqual(bodies[0].voice, { id: "voice_abc123" });
});
