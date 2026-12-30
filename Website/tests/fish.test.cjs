const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Transpile a TS module and run it with its imports swapped for test doubles
// (same loader as tests/voice-settings.test.cjs).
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

test("mapFishModel turns a Fish library entry into a picker voice", async () => {
  const { mapFishModel } = await import("../lib/fish.ts");
  assert.deepEqual(
    mapFishModel({
      _id: "8afa9a38f85e4c09a4d691735475e123",
      type: "tts",
      title: "Radio Host",
      tags: ["male", "narration"],
      languages: ["en-US"],
      visibility: "public",
      state: "trained",
    }),
    { id: "fish:8afa9a38f85e4c09a4d691735475e123", label: "Radio Host", source: "fish", free: false, gender: "man", accent: "English" },
  );
  // No gender tag: defaults to woman; unknown language keeps its code.
  const v = mapFishModel({ _id: "abc", title: "Narrator", languages: ["xx"] });
  assert.equal(v.gender, "woman");
  assert.equal(v.accent, "XX");
  assert.equal(v.label, "Narrator");
});

test("mapFishModel leaves out voices that cannot speak", async () => {
  const { mapFishModel } = await import("../lib/fish.ts");
  assert.equal(mapFishModel({ _id: "a", type: "svc" }), null);
  assert.equal(mapFishModel({ _id: "a", state: "training" }), null);
  assert.equal(mapFishModel({ _id: "a", state: "failed" }), null);
  assert.equal(mapFishModel({ _id: "a", visibility: "private" }), null);
  assert.equal(mapFishModel({ title: "no id" }), null);
  assert.equal(mapFishModel({}), null);
});

function meFishRoute(db, caller) {
  const settings = load("lib/settings.ts", { ...require("./helpers/memberships-off.cjs"), "@/lib/db": { sql: db.sql }, "@/lib/openrouter-key": require("../lib/openrouter-key.ts") });
  return load("app/api/me/fish/route.ts", {
    "next/server": require("next/server"),
    "@/auth": { auth: async () => null },
    "@/lib/current-user": { currentCaller: async () => caller },
    "@/lib/db": { sql: db.sql },
    "@/lib/settings": settings,
    "@/lib/voices": { FISH_GET_KEY_URL: "https://fish.audio/app/developers/get-started/" },
  });
}

const req = (body) =>
  new Request("https://app.test/api/me/fish", {
    method: body === undefined ? "GET" : "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });

test("me/fish: signed-out callers get 401", async () => {
  const route = meFishRoute(fakeDb(), null);
  assert.equal((await route.GET(req())).status, 401);
  assert.equal((await route.POST(req({ fish_api_key: "k" }))).status, 401);
});

test("me/fish: a user saves their own key, sees only a hint, and can clear it", async () => {
  const db = fakeDb({ fish_byok_required: "1" });
  const route = meFishRoute(db, { userId: "user-1" });
  const before = await (await route.GET(req())).json();
  assert.deepEqual(before, {
    byok_required: true,
    key_set: false,
    key_hint: null,
    get_key_url: "https://fish.audio/app/developers/get-started/",
  });
  const res = await route.POST(req({ fish_api_key: "  my-fish-key-123456  " }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(db.rows["fish_api_key:user-1"], "my-fish-key-123456");
  assert.equal(body.key_set, true);
  assert.equal(body.key_hint, "my-f…3456");
  assert.ok(!JSON.stringify(body).includes("my-fish-key-123456"));
  // Another user's key is a different row entirely.
  assert.equal(db.rows["fish_api_key:user-2"], undefined);
  const cleared = await (await route.POST(req({ clear_fish_api_key: true }))).json();
  assert.equal(cleared.key_set, false);
  assert.equal(db.rows["fish_api_key:user-1"], undefined);
});

test("me/fish: a malformed key is rejected and nothing is written", async () => {
  const db = fakeDb();
  const route = meFishRoute(db, { userId: "user-1" });
  assert.equal((await route.POST(req({ fish_api_key: "has spaces" }))).status, 400);
  assert.equal((await route.POST(req({ fish_api_key: "x".repeat(301) }))).status, 400);
  assert.equal((await route.POST(req({}))).status, 400);
  assert.deepEqual(db.rows, {});
});
