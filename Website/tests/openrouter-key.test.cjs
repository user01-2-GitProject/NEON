const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const { pickOpenRouterKey } = require("../lib/openrouter-key.ts");

// Dummy values only; never a real key.
const MAIN = "sk-or-main-aaaaaaaaaaaaaaaa1111";
const BACKUP = "sk-or-backup-bbbbbbbbbbbbbb2222";
const MAIN_ENV = "sk-or-mainenv-cccccccccccc3333";
const BACKUP_ENV = "sk-or-backupenv-dddddddddd4444";

test("the main key is used by default and the backup never is", () => {
  const pick = pickOpenRouterKey({ openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP }, {});
  assert.equal(pick.slot, "primary");
  assert.equal(pick.apiKey, MAIN);
});

test("a missing main key does not fall over to the backup: only running out of credit does", () => {
  const pick = pickOpenRouterKey({ openrouter_api_key_backup: BACKUP }, { OPENROUTER_API_KEY_BACKUP: BACKUP_ENV });
  assert.equal(pick.slot, "primary");
  assert.equal(pick.apiKey, null);
});

test("only the switch moves to the backup, and a missing backup never falls back to main", () => {
  const swapped = pickOpenRouterKey(
    { openrouter_key_slot: "backup", openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP },
    { OPENROUTER_API_KEY: MAIN_ENV },
  );
  assert.equal(swapped.apiKey, BACKUP);
  const empty = pickOpenRouterKey({ openrouter_key_slot: "backup", openrouter_api_key: MAIN }, { OPENROUTER_API_KEY: MAIN_ENV });
  assert.equal(empty.slot, "backup");
  assert.equal(empty.apiKey, null);
});

test("a saved key wins over the server secret on each track; odd switch values mean main", () => {
  assert.equal(pickOpenRouterKey({}, { OPENROUTER_API_KEY: MAIN_ENV }).apiKey, MAIN_ENV);
  assert.equal(pickOpenRouterKey({ openrouter_key_slot: "backup" }, { OPENROUTER_API_KEY_BACKUP: BACKUP_ENV }).apiKey, BACKUP_ENV);
  const both = pickOpenRouterKey({ openrouter_key_slot: "backup", openrouter_api_key_backup: BACKUP }, { OPENROUTER_API_KEY_BACKUP: BACKUP_ENV });
  assert.equal(both.apiKey, BACKUP);
  assert.equal(both.backupSource, "settings");
  for (const odd of ["BACKUP", "secondary", "1", ""]) {
    assert.equal(pickOpenRouterKey({ openrouter_key_slot: odd, openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP }, {}).apiKey, MAIN);
  }
});

// ---- Every caller goes through resolveLlmConfig ----

function load(path, modules) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (!(name in modules)) throw new Error(`unexpected import ${name}`);
    return modules[name];
  }, exports);
  return exports;
}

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

const keyModule = require("../lib/openrouter-key.ts");
const settingsWith = (db) => load("lib/settings.ts", { ...require("./helpers/memberships-off.cjs"), "@/lib/db": { sql: db.sql }, "@/lib/openrouter-key": keyModule });
const route = (db, owner) =>
  load("app/api/settings/route.ts", {
    "next/server": require("next/server"),
    "@/lib/settings": settingsWith(db),
    "@/lib/token-owner": { ownerId: async () => owner },
    "@/lib/openrouter-key": keyModule,
  });
const post = (body) => new Request("http://x/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("resolveLlmConfig hands every caller the key on the active track", async () => {
  const db = fakeDb({ llm_provider: "openrouter", openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP });
  const settings = settingsWith(db);
  assert.equal((await settings.resolveLlmConfig()).openRouterApiKey, MAIN);
  db.rows.openrouter_key_slot = "backup";
  const cfg = await settings.resolveLlmConfig();
  assert.equal(cfg.openRouterApiKey, BACKUP);
  assert.equal(cfg.openRouterKeySlot, "backup");
});

test("no OpenRouter caller reads the key env vars around the switch", () => {
  const { readdirSync } = require("node:fs");
  const files = ["lib", "app", "components"].flatMap(function walk(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : [],
    );
  });
  for (const f of files) {
    if (f === "lib/openrouter-key.ts") continue;
    const src = readFileSync(f, "utf8");
    assert.ok(!/process\.env\.OPENROUTER_API_KEY(?!_)/.test(src), `${f} reads OPENROUTER_API_KEY directly`);
    assert.ok(!/OPENROUTER_API_KEY_BACKUP/.test(src), `${f} reads the backup key directly`);
    assert.ok(!/openrouter_api_key_backup/.test(src) || f.endsWith("settings.ts") || f.endsWith("route.ts") || f.endsWith("OpenRouterKeyTrack.tsx"), `${f} touches the backup setting`);
  }
});

test("the owner sees which track is live and masked hints, never a key", async () => {
  const db = fakeDb({ openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP });
  const body = await (await route(db, "owner").GET()).json();
  assert.equal(body.openrouter_key_slot, "primary");
  assert.equal(body.openrouter_backup_key_set, true);
  assert.equal(body.openrouter_backup_key_source, "settings");
  const text = JSON.stringify(body);
  assert.ok(!text.includes(MAIN) && !text.includes(BACKUP));
});

test("swapping needs the owner, an explicit slot and confirm_swap", async () => {
  const db = fakeDb({ openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP });
  assert.equal((await route(db, null).POST(post({ openrouter_key_slot: "backup", confirm_swap: true }))).status, 403);
  assert.equal((await route(db, "owner").POST(post({ openrouter_key_slot: "backup" }))).status, 400);
  assert.equal((await route(db, "owner").POST(post({ openrouter_key_slot: "spare", confirm_swap: true }))).status, 400);
  assert.equal(db.rows.openrouter_key_slot, undefined);
  // An ordinary settings save never moves the track.
  assert.equal((await route(db, "owner").POST(post({ provider: "openrouter", openrouter_model: "x/y" }))).status, 200);
  assert.equal(db.rows.openrouter_key_slot, undefined);

  const res = await route(db, "owner").POST(post({ openrouter_key_slot: "backup", confirm_swap: true }));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).openrouter_key_slot, "backup");
  assert.equal(db.rows.openrouter_key_slot, "backup");
  assert.ok(db.rows.openrouter_key_slot_changed_at);

  const back = await route(db, "owner").POST(post({ openrouter_key_slot: "primary", confirm_swap: true }));
  assert.equal((await back.json()).openrouter_key_slot, "primary");
  assert.equal(db.rows.openrouter_key_slot_changed_by, "owner");
});

test("can't swap onto an empty track, or clear the key the site runs on", async () => {
  const db = fakeDb({ openrouter_api_key: MAIN });
  assert.equal((await route(db, "owner").POST(post({ openrouter_key_slot: "backup", confirm_swap: true }))).status, 409);
  assert.equal(db.rows.openrouter_key_slot, undefined);
  assert.equal((await route(db, "owner").POST(post({ clear_openrouter_api_key: true }))).status, 409);
  assert.equal(db.rows.openrouter_api_key, MAIN);

  assert.equal((await route(db, "owner").POST(post({ openrouter_api_key_backup: BACKUP }))).status, 200);
  assert.equal(db.rows.openrouter_api_key_backup, BACKUP);
  assert.equal(db.rows.openrouter_key_slot, undefined, "saving the backup leaves it locked");
  assert.equal((await route(db, "owner").POST(post({ openrouter_key_slot: "backup", confirm_swap: true }))).status, 200);
  assert.equal((await route(db, "owner").POST(post({ clear_openrouter_api_key_backup: true }))).status, 409);
  assert.equal((await route(db, "owner").POST(post({ clear_openrouter_api_key: true }))).status, 200, "the idle main key can be cleared");
});

test("a non-owner can't save or clear the backup key", async () => {
  const db = fakeDb({ openrouter_api_key: MAIN });
  assert.equal((await route(db, null).POST(post({ openrouter_api_key_backup: BACKUP }))).status, 403);
  assert.equal(db.rows.openrouter_api_key_backup, undefined);
});

test("Settings says when the website swapped by itself, and when no key has credit", async () => {
  const at = new Date().toISOString();
  const db = fakeDb({ openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP, openrouter_key_slot: "backup", openrouter_key_slot_changed_by: "auto", openrouter_key_slot_changed_at: at });
  let view = await (await route(db, "owner").GET()).json();
  assert.equal(view.openrouter_key_slot_changed_by, "auto");
  assert.equal(view.openrouter_out_of_credit_at, null);
  db.rows.openrouter_out_of_credit_at = at;
  view = await (await route(db, "owner").GET()).json();
  assert.equal(view.openrouter_out_of_credit_at, at);
  // Old news: the site asks again on every call, and would have said so.
  db.rows.openrouter_out_of_credit_at = new Date(Date.now() - 25 * 3600_000).toISOString();
  view = await (await route(db, "owner").GET()).json();
  assert.equal(view.openrouter_out_of_credit_at, null);
});

test("a new key or a swap by an owner clears the out-of-credit note, so the next one is told again", async () => {
  for (const change of [{ openrouter_api_key: "sk-or-new-eeeeeeeeeeeeeeee5555" }, { openrouter_api_key_backup: "sk-or-new-eeeeeeeeeeeeeeee5555" }, { openrouter_key_slot: "primary", confirm_swap: true }]) {
    const db = fakeDb({ openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP, openrouter_key_slot: "backup", openrouter_out_of_credit_at: new Date().toISOString() });
    assert.equal((await route(db, "owner").POST(post(change))).status, 200);
    assert.equal(db.rows.openrouter_out_of_credit_at, undefined);
  }
  const db = fakeDb({ openrouter_api_key: MAIN, openrouter_out_of_credit_at: "2026-12-31T00:00:00.000Z" });
  await route(db, "owner").POST(post({ openrouter_model: "x/y" }));
  assert.ok(db.rows.openrouter_out_of_credit_at, "another setting leaves it");
});

test("checking both keys says whether each works and whether they share one account, and shows no key", async () => {
  const { checkKeys } = require("../lib/openrouter-check.ts");
  const accounts = (main, backup) => async (_url, init) => {
    const data = init.headers.Authorization === `Bearer ${MAIN}` ? main : backup;
    return data ? Response.json({ data }) : Response.json({ error: { code: 401 } }, { status: 401 });
  };
  const info = (over) => ({ label: MAIN, creator_user_id: "user_a", organization_id: null, usage_daily: 1.25, limit_remaining: null, is_free_tier: false, ...over });
  const both = { primary: MAIN, backup: BACKUP };

  const apart = await checkKeys(both, accounts(info(), info({ creator_user_id: "user_b", limit_remaining: 5 })));
  assert.deepEqual(apart, {
    main: { state: "works", spent_today: 1.25, limit_left: null, never_paid: false },
    backup: { state: "works", spent_today: 1.25, limit_left: 5, never_paid: false },
    same_account: false,
  });
  assert.ok(!JSON.stringify(apart).includes("sk-or"));
  assert.equal((await checkKeys(both, accounts(info(), info()))).same_account, true);
  assert.equal((await checkKeys(both, accounts(info(), info({ organization_id: "org_1" })))).same_account, false);
  assert.equal((await checkKeys({ primary: MAIN, backup: MAIN }, accounts(info(), null))).same_account, true);
  assert.equal((await checkKeys(both, accounts(info({ creator_user_id: null }), info()))).same_account, null);

  const off = await checkKeys(both, accounts(info(), null));
  assert.equal(off.backup.state, "refused");
  assert.equal(off.same_account, null);
  assert.equal((await checkKeys({ primary: MAIN, backup: null }, accounts(info(), null))).backup.state, "none");
  assert.equal((await checkKeys(both, async () => { throw new TypeError("down"); })).main.state, "no_answer");
});

test("only an owner can check the keys", async () => {
  const check = (owner) => load("app/api/settings/openrouter-check/route.ts", {
    "next/server": require("next/server"),
    "@/lib/settings": { getSettings: async () => ({}) },
    "@/lib/token-owner": { ownerId: async () => owner },
    "@/lib/openrouter-key": keyModule,
    "@/lib/openrouter-check": { checkKeys: async () => ({ same_account: false }) },
  });
  assert.equal((await check(null).POST()).status, 403);
  assert.equal((await check("owner").POST()).status, 200);
});
