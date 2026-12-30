const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Transpile a TS module and run it with its imports swapped for test doubles.
function load(path, modules) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (!(name in modules)) throw new Error(`unexpected import ${name}`);
    return modules[name];
  }, exports);
  return exports;
}

// A fake app_settings table behind the sql tag.
function fakeDb(initial = {}) {
  const rows = { ...initial };
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    if (/^\s*select key, value from app_settings/.test(text)) return Object.entries(rows).map(([key, value]) => ({ key, value }));
    if (/delete from app_settings/.test(text)) { delete rows[values[0]]; return []; }
    if (/insert into app_settings/.test(text)) { rows[values[0]] = values[1]; return []; }
    throw new Error(`unexpected sql: ${text}`);
  };
  return { sql, rows };
}

const settingsWith = (db) => load("lib/settings.ts", { ...require("./helpers/memberships-off.cjs"), "@/lib/db": { sql: db.sql }, "@/lib/openrouter-key": require("../lib/openrouter-key.ts") });

function voiceRoute(db, owner) {
  return load("app/api/settings/voice/route.ts", {
    "next/server": require("next/server"),
    "@/lib/settings": settingsWith(db),
    "@/lib/token-owner": { ownerId: async () => owner },
  });
}

const post = (body) =>
  new Request("https://app.test/api/settings/voice", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

test("ttsConfigFrom: saved settings beat env, env beats defaults", () => {
  const { ttsConfigFrom } = settingsWith(fakeDb());
  assert.deepEqual(ttsConfigFrom({}, {}), {
    provider: "openai", openAiApiKey: null, openAiVoice: "alloy", openAiModel: "gpt-4o-mini-tts",
    fishApiKey: null, fishModel: "s3-pro", fishByokRequired: false,
    assemblyAiApiKey: null, assemblyAiVoice: "aai-kyla", assemblyAiModel: "assemblyai-tts-1-1", elevenLabsApiKey: null,
  });
  const env = { TTS_PROVIDER: "local", OPENAI_API_KEY: "sk-env", OPENAI_TTS_VOICE: "nova", OPENAI_TTS_MODEL: "tts-1" };
  assert.deepEqual(ttsConfigFrom({}, env), {
    provider: "local", openAiApiKey: "sk-env", openAiVoice: "nova", openAiModel: "tts-1",
    fishApiKey: null, fishModel: "s3-pro", fishByokRequired: false,
    assemblyAiApiKey: null, assemblyAiVoice: "aai-kyla", assemblyAiModel: "assemblyai-tts-1-1", elevenLabsApiKey: null,
  });
  const saved = { tts_provider: "openai", openai_tts_api_key: "sk-saved", openai_tts_voice: "onyx", openai_tts_model: "gpt-4o-mini-tts" };
  assert.deepEqual(ttsConfigFrom(saved, env), {
    provider: "openai", openAiApiKey: "sk-saved", openAiVoice: "onyx", openAiModel: "gpt-4o-mini-tts",
    fishApiKey: null, fishModel: "s3-pro", fishByokRequired: false,
    assemblyAiApiKey: null, assemblyAiVoice: "aai-kyla", assemblyAiModel: "assemblyai-tts-1-1", elevenLabsApiKey: null,
  });
  assert.equal(ttsConfigFrom({ tts_provider: "bogus" }, {}).provider, "openai");
});

test("ttsConfigFrom: fish key, engine and byok toggle follow settings then env", () => {
  const { ttsConfigFrom } = settingsWith(fakeDb());
  const env = { FISH_API_KEY: "fish-env", FISH_TTS_MODEL: "s2.1-pro" };
  assert.deepEqual(ttsConfigFrom({}, env), {
    provider: "openai", openAiApiKey: null, openAiVoice: "alloy", openAiModel: "gpt-4o-mini-tts",
    fishApiKey: "fish-env", fishModel: "s2.1-pro", fishByokRequired: false,
    assemblyAiApiKey: null, assemblyAiVoice: "aai-kyla", assemblyAiModel: "assemblyai-tts-1-1", elevenLabsApiKey: null,
  });
  const saved = { fish_api_key: "fish-saved", fish_tts_model: "drama-3", fish_byok_required: "1", tts_provider: "fish" };
  assert.deepEqual(ttsConfigFrom(saved, env), {
    provider: "fish", openAiApiKey: null, openAiVoice: "alloy", openAiModel: "gpt-4o-mini-tts",
    fishApiKey: "fish-saved", fishModel: "drama-3", fishByokRequired: true,
    assemblyAiApiKey: null, assemblyAiVoice: "aai-kyla", assemblyAiModel: "assemblyai-tts-1-1", elevenLabsApiKey: null,
  });
  // An unknown engine name falls back to the default rather than reaching Fish.
  assert.equal(ttsConfigFrom({ fish_tts_model: "nope" }, {}).fishModel, "s3-pro");
});

test("fishKeyFrom: own key wins; the site key covers everyone until byok is on", () => {
  const { fishKeyFrom } = settingsWith(fakeDb());
  const site = { fish_api_key: "site-key" };
  assert.deepEqual(fishKeyFrom(site, {}, "user-1"), { apiKey: "site-key", byokRequired: false, ownKey: false });
  assert.deepEqual(fishKeyFrom(site, {}, null), { apiKey: "site-key", byokRequired: false, ownKey: false });
  const own = { fish_api_key: "site-key", "fish_api_key:user-1": "own-key" };
  assert.deepEqual(fishKeyFrom(own, {}, "user-1"), { apiKey: "own-key", byokRequired: false, ownKey: true });
  const byok = { fish_api_key: "site-key", fish_byok_required: "1" };
  assert.deepEqual(fishKeyFrom(byok, {}, "user-1"), { apiKey: null, byokRequired: true, ownKey: false });
  assert.deepEqual(fishKeyFrom({ ...byok, "fish_api_key:user-1": "own-key" }, {}, "user-1"), {
    apiKey: "own-key", byokRequired: true, ownKey: true,
  });
  assert.deepEqual(fishKeyFrom({}, { FISH_API_KEY: "env-key" }, "user-1"), {
    apiKey: "env-key", byokRequired: false, ownKey: false,
  });
});

test("pickOpenAiVoice keeps built-in voices and falls back for cloned names", () => {
  const { pickOpenAiVoice } = settingsWith(fakeDb());
  assert.equal(pickOpenAiVoice("Nova", "alloy"), "nova");
  assert.equal(pickOpenAiVoice("jimmy-clone", "alloy"), "alloy");
  assert.equal(pickOpenAiVoice(null, "onyx"), "onyx");
});

test("voice settings are owner-only", async () => {
  const db = fakeDb({ openai_tts_api_key: "sk-secret-123456" });
  const route = voiceRoute(db, null);
  assert.equal((await route.GET()).status, 403);
  assert.equal((await route.POST(post({ openai_api_key: "sk-evil" }))).status, 403);
  assert.equal(db.rows.openai_tts_api_key, "sk-secret-123456");
});

test("saving a key stores it but never returns it", async () => {
  const db = fakeDb();
  const route = voiceRoute(db, "owner-1");
  const res = await route.POST(post({ provider: "openai", openai_api_key: "  sk-proj-abcdefghijklmnop  ", openai_voice: "nova" }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(db.rows.openai_tts_api_key, "sk-proj-abcdefghijklmnop");
  assert.equal(db.rows.openai_tts_voice, "nova");
  assert.equal(db.rows.tts_provider, "openai");
  assert.equal(body.openai_key_set, true);
  assert.equal(body.openai_key_source, "settings");
  assert.equal(body.openai_key_hint, "sk-p…mnop");
  assert.equal(body.openai_voice, "nova");
  assert.ok(!JSON.stringify(body).includes("abcdefghijklmnop"));
});

test("bad input is rejected and nothing is written", async () => {
  const db = fakeDb();
  const route = voiceRoute(db, "owner-1");
  for (const bad of [{ provider: "nope" }, { openai_voice: "darth" }, { openai_api_key: "sk with spaces" }, { openai_api_key: "x".repeat(301) }]) {
    assert.equal((await route.POST(post(bad))).status, 400, JSON.stringify(bad));
  }
  assert.equal((await route.POST(post("not json"))).status, 400);
  assert.deepEqual(db.rows, {});
});

test("clearing the key and picking the default voice remove the rows", async () => {
  const db = fakeDb({ openai_tts_api_key: "sk-secret-123456", openai_tts_voice: "nova" });
  const route = voiceRoute(db, "owner-1");
  const body = await (await route.POST(post({ clear_openai_api_key: true, openai_voice: "alloy" }))).json();
  assert.deepEqual(db.rows, {});
  assert.equal(body.openai_voice, "alloy");
  assert.equal(body.openai_key_hint, null);
});

test("fish: site key, engine and byok toggle save through the voice route", async () => {
  const db = fakeDb();
  const route = voiceRoute(db, "owner-1");
  const res = await route.POST(post({ fish_api_key: "  fish-key-1234567890  ", fish_model: "s2.1-pro", fish_byok_required: true }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(db.rows.fish_api_key, "fish-key-1234567890");
  assert.equal(db.rows.fish_tts_model, "s2.1-pro");
  assert.equal(db.rows.fish_byok_required, "1");
  assert.equal(body.fish_key_set, true);
  assert.equal(body.fish_key_source, "settings");
  assert.equal(body.fish_key_hint, "fish…7890");
  assert.equal(body.fish_model, "s2.1-pro");
  assert.equal(body.fish_byok_required, true);
  assert.ok(!JSON.stringify(body).includes("fish-key-1234567890"));
  // Turning byok back off and clearing removes the rows again.
  const body2 = await (await route.POST(post({ fish_byok_required: false, clear_fish_api_key: true }))).json();
  assert.deepEqual(db.rows, { fish_tts_model: "s2.1-pro" });
  assert.equal(body2.fish_key_set, false);
  assert.equal(body2.fish_byok_required, false);
});

test("fish: bad engine, bad key and non-boolean toggle are rejected", async () => {
  const db = fakeDb();
  const route = voiceRoute(db, "owner-1");
  for (const bad of [{ fish_model: "nope" }, { fish_api_key: "has spaces in it" }, { fish_api_key: "x".repeat(301) }, { fish_byok_required: "yes" }]) {
    assert.equal((await route.POST(post(bad))).status, 400, JSON.stringify(bad));
  }
  assert.deepEqual(db.rows, {});
});

test("assemblyai: key, voice and model follow settings then env", () => {
  const { ttsConfigFrom } = settingsWith(fakeDb());
  const env = { ASSEMBLYAI_API_KEY: "aai-env", ASSEMBLYAI_TTS_VOICE: "aai-hoyt", ASSEMBLYAI_TTS_MODEL: "assemblyai-tts-1" };
  const fromEnv = ttsConfigFrom({}, env);
  assert.equal(fromEnv.assemblyAiApiKey, "aai-env");
  assert.equal(fromEnv.assemblyAiVoice, "aai-hoyt");
  assert.equal(fromEnv.assemblyAiModel, "assemblyai-tts-1");
  const saved = { tts_provider: "assemblyai", assemblyai_api_key: "saved-key", assemblyai_tts_voice: "aai-selena", assemblyai_tts_model: "not-a-model" };
  const fromSaved = ttsConfigFrom(saved, env);
  assert.equal(fromSaved.provider, "assemblyai");
  assert.equal(fromSaved.assemblyAiApiKey, "saved-key");
  assert.equal(fromSaved.assemblyAiVoice, "aai-selena");
  // An unknown model name falls back to the default rather than reaching the API.
  assert.equal(fromSaved.assemblyAiModel, "assemblyai-tts-1-1");
});

test("assemblyai: key, voice and model save through the voice route", async () => {
  const db = fakeDb();
  const route = voiceRoute(db, "owner-1");
  const res = await route.POST(post({
    provider: "assemblyai",
    assemblyai_api_key: "  aai-key-1234567890  ",
    assemblyai_voice: "aai-selena",
    assemblyai_model: "assemblyai-tts-1",
  }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(db.rows.assemblyai_api_key, "aai-key-1234567890");
  assert.equal(db.rows.assemblyai_tts_voice, "aai-selena");
  assert.equal(db.rows.assemblyai_tts_model, "assemblyai-tts-1");
  assert.equal(db.rows.tts_provider, "assemblyai");
  assert.equal(body.assemblyai_key_set, true);
  assert.equal(body.assemblyai_key_source, "settings");
  assert.equal(body.assemblyai_key_hint, "aai-…7890");
  assert.ok(!JSON.stringify(body).includes("aai-key-1234567890"));
  // The default voice and the saved key can be cleared again.
  const body2 = await (await route.POST(post({ assemblyai_voice: "aai-kyla", clear_assemblyai_api_key: true }))).json();
  assert.deepEqual(db.rows, { tts_provider: "assemblyai", assemblyai_tts_model: "assemblyai-tts-1" });
  assert.equal(body2.assemblyai_key_set, false);
  assert.equal(body2.assemblyai_voice, "aai-kyla");
});

test("assemblyai: bad model, bad voice and bad key are rejected", async () => {
  const db = fakeDb();
  const route = voiceRoute(db, "owner-1");
  for (const bad of [
    { assemblyai_model: "nope" },
    { assemblyai_voice: "has spaces" },
    { assemblyai_voice: 42 },
    { assemblyai_api_key: "has spaces in it" },
    { assemblyai_api_key: "x".repeat(301) },
  ]) {
    assert.equal((await route.POST(post(bad))).status, 400, JSON.stringify(bad));
  }
  assert.deepEqual(db.rows, {});
});

test("elevenlabs: key saves, stays hidden, clears, and bad keys are rejected", async () => {
  const db = fakeDb();
  const route = voiceRoute(db, "owner-1");
  const body = await (await route.POST(post({ provider: "elevenlabs", elevenlabs_api_key: "  sk_eleven1234567890  " }))).json();
  assert.equal(db.rows.elevenlabs_api_key, "sk_eleven1234567890");
  assert.equal(db.rows.tts_provider, "elevenlabs");
  assert.equal(body.elevenlabs_key_source, "settings");
  assert.ok(!JSON.stringify(body).includes("sk_eleven1234567890"));
  const body2 = await (await route.POST(post({ clear_elevenlabs_api_key: true }))).json();
  assert.equal(db.rows.elevenlabs_api_key, undefined);
  assert.equal(body2.elevenlabs_key_set, false);
  assert.equal((await route.POST(post({ elevenlabs_api_key: "has spaces" }))).status, 400);
});
