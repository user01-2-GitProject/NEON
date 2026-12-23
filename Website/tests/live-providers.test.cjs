const test = require("node:test");
const assert = require("node:assert/strict");
const { sql, useDriver } = require("../lib/db.ts");
const { createSqliteClient } = require("../lib/db-sqlite.ts");
const providers = require("../lib/live-providers.ts");

test("LIVE-only secrets stay encrypted, scoped and out of status responses", async (t) => {
  const names = ["LIVE_KEY_SECRET", "LIVE_OPENROUTER_API_KEY", "LIVE_OPENAI_API_KEY", "LIVE_SSP_API_KEY"];
  const previous = names.map((n) => process.env[n]);
  t.after(() =>
    names.forEach((n, i) => {
      if (previous[i] === undefined) delete process.env[n];
      else process.env[n] = previous[i];
    }),
  );
  names.forEach((n) => delete process.env[n]);
  useDriver(createSqliteClient(":memory:"));
  const keys = { agent: "dummy-agent-key", tts: "dummy-voice-key", ssp: "dummy-spare-key" };
  assert.equal(await providers.writeLiveSettings(keys), 503);
  process.env.LIVE_KEY_SECRET = "temporary-test-secret-do-not-use-in-real-deployments";
  assert.equal(await providers.writeLiveSettings({ voice: "openai" }), 422);
  assert.equal(await providers.writeLiveSettings({ ...keys, voice: "edge" }), 200);
  assert.equal(await providers.liveVoice("Nova"), null);
  assert.equal(await providers.liveAgentKey(), keys.agent);
  assert.deepEqual((await providers.status()).requiredKeys, []);
  const raw = JSON.stringify(await sql`select * from app_settings`);
  const publicStatus = JSON.stringify(await providers.status());
  for (const k of Object.values(keys)) {
    assert.equal(raw.includes(k), false);
    assert.equal(publicStatus.includes(k), false);
  }
  assert.equal(await providers.writeLiveSettings({ voice: "openai", agent: "" }), 200);
  assert.deepEqual(await providers.liveVoice("Rex"), { voice: "onyx", apiKey: keys.tts });
  assert.equal(await providers.liveVoice("Guest"), null);
  assert.equal(await providers.writeLiveSettings({ clear_tts: true }), 422);
  process.env.LIVE_OPENROUTER_API_KEY = "dummy-environment";
  assert.equal(await providers.writeLiveSettings({ clear_agent: true }), 200);
  assert.equal(await providers.liveAgentKey(), "dummy-environment");
  await sql`update app_settings set value=(select value from app_settings where key='live_provider_ssp') where key='live_provider_tts'`;
  await assert.rejects(providers.liveVoice("Nova"));
  assert.deepEqual((await providers.status()).requiredKeys, ["tts"]);
  assert.match((await providers.status()).sources.tts, /Locked/);
});

test("provider routes require owner and admin view, deny insecure writes",async()=>{
  const ts=require("typescript");
  const code=ts.transpileModule(require("node:fs").readFileSync("app/api/settings/live/route.ts","utf8"),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  let owner=false,admin=false,writes=0;
  const deps={
    "@/lib/token-owner":{ownerId:async()=>owner?"owner":null},
    "@/auth":{auth:async()=>({})},
    "@/lib/view-as-server":{viewingAsOwner:async()=>admin},
    "@/lib/live-providers":{status:async()=>({sources:{agent:"Saved for LIVE"}}),writeLiveSettings:async()=>{writes++;return 200;}}
  };
  const routes={};
  new Function("require","exports",code)(name=>deps[name],routes);
  const save=(url="https://example.test/api/settings/live")=>routes.PUT(new Request(url,{method:"PUT",headers:{"Content-Type":"application/json"},body:'{"agent":"dummy-secret"}'}));
  assert.equal((await routes.GET()).status,403);
  assert.equal((await save()).status,403);
  owner=true;
  assert.equal((await save()).status,403);
  admin=true;
  assert.equal((await save("http://example.test/api/settings/live")).status,403);
  assert.equal(writes,0);
  const r=await save();
  assert.equal(writes,1);
  assert.equal(r.status,200);
  assert.equal((await r.text()).includes("dummy-secret"),false);
});

test("Edge needs only dialogue credentials and accepts the network key", async (t) => {
  useDriver(createSqliteClient(":memory:"));
  t.mock.method(global, "fetch", async () => assert.fail("unexpected provider call"));
  for (const name of ["OPENROUTER_API_KEY", "LIVE_OPENROUTER_API_KEY"]) {
    const old = process.env[name];
    t.after(() => {
      if (old === undefined) delete process.env[name];
      else process.env[name] = old;
    });
    delete process.env[name];
  }
  assert.deepEqual((await providers.status()).requiredKeys, ["agent"]);
  process.env.OPENROUTER_API_KEY = "dummy-network-key";
  assert.deepEqual((await providers.status()).requiredKeys, []);
  assert.equal(global.fetch.mock.callCount(), 0);
});

test("AssemblyAI uses the network key for distinct LIVE hosts only", async (t) => {
  useDriver(createSqliteClient(":memory:"));
  const old = process.env.ASSEMBLYAI_API_KEY;
  t.after(() => {
    if (old === undefined) delete process.env.ASSEMBLYAI_API_KEY;
    else process.env.ASSEMBLYAI_API_KEY = old;
  });
  delete process.env.ASSEMBLYAI_API_KEY;
  assert.equal(await providers.writeLiveSettings({voice:"assemblyai"}), 422);
  await sql`insert into app_settings(key,value) values('assemblyai_api_key','dummy-assembly-key')`;
  assert.equal(await providers.writeLiveSettings({voice:"assemblyai"}), 200);
  const status = await providers.status();
  assert.equal(status.voice, "assemblyai");
  assert.equal(JSON.stringify(status).includes("dummy-assembly-key"), false);
  assert.equal(status.requiredKeys.includes("assemblyai"), false);
  assert.deepEqual(await providers.liveVoice("Rex"), {voice:"assemblyai:aai-gregorio"});
  assert.deepEqual(await providers.liveVoice("Nova"), {voice:"assemblyai:aai-kyla"});
  assert.equal(await providers.liveVoice("Guest"), null);
  await sql`delete from app_settings where key='assemblyai_api_key'`;
  assert.ok((await providers.status()).requiredKeys.includes("assemblyai"));
  assert.equal(await providers.writeLiveSettings({voice:"edge"}), 200);
  assert.equal(await providers.liveVoice("Rex"), null);
});

test("on the backup track LIVE steps aside for the backup key", async (t) => {
  const names = ["LIVE_KEY_SECRET", "LIVE_OPENROUTER_API_KEY", "OPENROUTER_API_KEY", "OPENROUTER_API_KEY_BACKUP"];
  const previous = names.map((n) => process.env[n]);
  t.after(() => names.forEach((n, i) => (previous[i] === undefined ? delete process.env[n] : (process.env[n] = previous[i]))));
  names.forEach((n) => delete process.env[n]);
  useDriver(createSqliteClient(":memory:"));
  const { setSettings } = require("../lib/settings.ts");
  process.env.LIVE_OPENROUTER_API_KEY = "dummy-live-only";
  await setSettings({ openrouter_api_key: "dummy-main", openrouter_key_slot: "backup" });
  let s = await providers.status();
  assert.equal(s.sources.agent, "No backup key");
  assert.ok(s.requiredKeys.includes("agent"));
  await setSettings({ openrouter_api_key_backup: "dummy-backup" });
  s = await providers.status();
  assert.equal(s.sources.agent, "Backup OpenRouter key");
  assert.ok(!JSON.stringify(s).includes("dummy-"));
  await setSettings({ openrouter_key_slot: null });
  assert.equal((await providers.status()).sources.agent, "LIVE environment");
});

test("LIVE's chat uses the backup key once swapped, and its own key otherwise", async (t) => {
  const names = ["LIVE_KEY_SECRET", "LIVE_OPENROUTER_API_KEY", "OPENROUTER_API_KEY", "OPENROUTER_API_KEY_BACKUP", "LLM_PROVIDER"];
  const previous = names.map((n) => process.env[n]);
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    names.forEach((n, i) => (previous[i] === undefined ? delete process.env[n] : (process.env[n] = previous[i])));
  });
  names.forEach((n) => delete process.env[n]);
  useDriver(createSqliteClient(":memory:"));
  const { setSettings } = require("../lib/settings.ts");
  const { channelChat } = require("../lib/live-channel-runtime.ts");
  const seen = [];
  globalThis.fetch = async (_url, init) => {
    seen.push(new Headers(init.headers).get("authorization"));
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
  };
  process.env.LIVE_OPENROUTER_API_KEY = "dummy-live-only";
  await setSettings({ openrouter_api_key: "dummy-main", openrouter_api_key_backup: "dummy-backup" });
  await (await channelChat())("m", "s", "u");
  await setSettings({ openrouter_key_slot: "backup" });
  await (await channelChat())("m", "s", "u");
  assert.deepEqual(seen, ["Bearer dummy-live-only", "Bearer dummy-backup"]);
  await setSettings({ openrouter_api_key_backup: null });
  assert.equal(await channelChat(), null, "no quiet fallback to the main or LIVE key");
});
