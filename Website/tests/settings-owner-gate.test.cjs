const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Transpile a TS module and run it with its imports swapped for test doubles.
// Same harness as voice-settings.test.cjs.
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

const openRouterKey = require("../lib/openrouter-key.ts");
const settingsWith = (db) => load("lib/settings.ts", { ...require("./helpers/memberships-off.cjs"), "@/lib/db": { sql: db.sql }, "@/lib/openrouter-key": openRouterKey });

function settingsRoute(db, owner) {
  return load("app/api/settings/route.ts", {
    "next/server": require("next/server"),
    "@/lib/settings": settingsWith(db),
    "@/lib/token-owner": { ownerId: async () => owner },
    "@/lib/openrouter-key": openRouterKey,
  });
}

const LIVE_KEY = "sk-live-abcdefghijklmnopqrstwxyz";

test("LLM settings read is owner-only: a non-owner gets 403 and no key hint", async () => {
  const db = fakeDb({ openrouter_api_key: LIVE_KEY });
  const route = settingsRoute(db, null);
  const res = await route.GET();
  assert.equal(res.status, 403);
  const body = await res.json();
  // The masked hint itself is owner-only: first/last 4 chars of the live key
  // must not reach a member (or a read_only bearer token — middleware
  // allows every GET to read-capable tokens).
  assert.ok(!JSON.stringify(body).includes("sk-l"));
  assert.ok(!JSON.stringify(body).includes("wxyz"));
  assert.ok(!JSON.stringify(body).includes(LIVE_KEY));
});

test("owner read returns the masked hint, never the key", async () => {
  const db = fakeDb({ openrouter_api_key: LIVE_KEY });
  const route = settingsRoute(db, "owner-1");
  const res = await route.GET();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.openrouter_key_set, true);
  assert.equal(body.openrouter_key_source, "settings");
  assert.equal(body.openrouter_key_hint, "sk-l…wxyz");
  assert.ok(!JSON.stringify(body).includes(LIVE_KEY));
});
