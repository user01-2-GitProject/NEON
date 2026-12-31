// The main OpenRouter key running out: the website moves to the backup key and
// tells the owners. Real SQLite, a stand-in for OpenRouter, made-up keys only.
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const db = require("../lib/db.ts");
const { createSqliteClient } = require("../lib/db-sqlite.ts");
const { openRouterSend, keyRefusal } = require("../lib/openrouter-backup.ts");
const alerts = require("../lib/openrouter-alert.ts");
const { llmFetch } = require("../lib/llm-router.ts");

const MAIN = "sk-or-main-aaaaaaaaaaaaaaaa1111";
const BACKUP = "sk-or-backup-bbbbbbbbbbbbbb2222";
const CHAT = "https://openrouter.ai/api/v1/chat/completions";

let mails;
let mailWorks;
const save = async (key, value) => { await db.sql`insert into app_settings (key, value) values (${key}, ${value}) on conflict (key) do update set value = excluded.value`; };
const read = async (key) => (await db.sql`select value from app_settings where key = ${key}`)[0]?.value;

beforeEach(async () => {
  delete process.env.LIVE_OPENROUTER_API_KEY;
  db.useDriver(createSqliteClient(":memory:"));
  for (const k of ["OPENROUTER_API_KEY", "OPENROUTER_API_KEY_BACKUP"]) delete process.env[k];
  process.env.OWNER_EMAILS = "one@example.com, two@example.com";
  mails = [];
  mailWorks = true;
  alerts.useAlertParts({
    mailer: async () => async (to, mail) => { if (!mailWorks) throw new Error("mail is down"); mails.push({ to, ...mail }); },
    fetchImpl: async () => Response.json({ data: { usage_daily: 4.1, usage_weekly: 9.8 } }),
  });
  await save("openrouter_api_key", MAIN);
  await save("openrouter_api_key_backup", BACKUP);
});

const refuse = (status, metadata, message = "no", headers) => Response.json({ error: { code: status, message, metadata } }, { status, headers });
const noCredit = () => refuse(402, { limit_source: "openrouter_credits" }, "This request requires more credits");
const crowded = (after = "0") => refuse(402, { limit_source: "openrouter_in_flight_budget" }, "busy", { "retry-after": after });
const good = () => Response.json({ choices: [{ message: { content: "hello" } }] });

/** OpenRouter, answering each key as told. */
function openRouter(answers) {
  const asked = [];
  const send = async (url, init) => {
    const key = new Headers(init.headers).get("authorization").slice(7);
    const who = key === MAIN ? "main" : key === BACKUP ? "backup" : "other";
    asked.push({ who, body: init.body });
    return answers[who](asked.filter((a) => a.who === who).length);
  };
  return { asked, send, who: () => asked.map((a) => a.who) };
}
const request = (key = MAIN) => ({ method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: '{"model":"x/y"}' });

test("only a key that can't pay counts as out of credit", async () => {
  const cases = [
    [noCredit(), "empty"],
    [refuse(402, undefined, "Insufficient credits"), "empty"],
    [refuse(402, { limit_source: "openrouter_key_limit" }), "limit"],
    [refuse(403, { limit_source: "openrouter_key_limit" }), "limit"],
    [refuse(403, { limit_source: "openrouter_workspace_budget" }), "limit"],
    [refuse(403, { limit_source: "openrouter_guardrail_budget" }), "limit"],
    [refuse(403, undefined, "Key limit exceeded (total limit)."), "limit"],
    [crowded(), "crowded"],
    [refuse(402, { provider_name: "SomeProvider" }), null],
    [refuse(403, { reasons: ["violence"] }, "flagged"), null],
    [refuse(403, { provider_name: "SomeProvider" }, "Key limit exceeded"), null],
    [refuse(400), null], [refuse(401), null], [refuse(408), null], [refuse(429), null], [refuse(502), null], [refuse(503), null],
    [new Response("<html>", { status: 402 }), "empty"],
    [good(), null],
  ];
  for (const [res, want] of cases) assert.equal(await keyRefusal(res), want, `${res.status} ${await res.clone().text()}`);
});

test("the call that hits the empty main key finishes on the backup, and the website stays there", async () => {
  const or = openRouter({ main: noCredit, backup: good });
  const res = await openRouterSend(or.send)(CHAT, request());
  assert.equal((await res.json()).choices[0].message.content, "hello");
  assert.deepEqual(or.who(), ["main", "backup"]);
  assert.equal(or.asked[0].body, or.asked[1].body);
  assert.equal(await read("openrouter_key_slot"), "backup");
  assert.equal(await read("openrouter_key_slot_changed_by"), "auto");
  assert.ok(await read("openrouter_key_slot_changed_at"));
});

test("every owner gets one email that says what happened, without any key in it", async () => {
  await db.sql`insert into llm_calls (run_id, job, model, usd) values ('r1', 'writer', 'x/y', 0.32)`;
  await db.sql`insert into llm_calls (run_id, job, model, usd, created_at) values ('r0', 'writer', 'x/y', 50, '2020-01-01T00:00:00.000Z')`;
  await openRouterSend(openRouter({ main: noCredit, backup: good }).send)(CHAT, request());
  assert.deepEqual(mails.map((m) => m.to), ["one@example.com", "two@example.com"]);
  assert.match(mails[0].subject, /backup/i);
  assert.match(mails[0].text, /\$4\.10 today/);
  assert.match(mails[0].text, /\$9\.80 this week/);
  assert.match(mails[0].text, /\$0\.32/);
  assert.match(mails[0].text, /something other than NEON/);
  for (const m of mails) assert.ok(!JSON.stringify(m).includes("sk-or"));
  assert.equal(await read("openrouter_key_alert"), undefined);
});

test("many calls failing at once make one swap and one alert, and all of them finish", async () => {
  const or = openRouter({ main: noCredit, backup: good });
  const all = await Promise.all(Array.from({ length: 12 }, () => openRouterSend(or.send)(CHAT, request())));
  assert.ok(all.every((r) => r.ok));
  assert.equal(mails.length, 2);
});

test("a run still holding the main key after the swap goes on, with no second alert", async () => {
  const or = openRouter({ main: noCredit, backup: good });
  await openRouterSend(or.send)(CHAT, request());
  assert.ok((await openRouterSend(or.send)(CHAT, request())).ok);
  assert.equal(mails.length, 2);
});

test("busy models, rate limits, bad requests and outages never touch the backup", async () => {
  for (const status of [400, 401, 403, 408, 429, 500, 502, 503]) {
    const or = openRouter({ main: () => refuse(status), backup: good });
    assert.equal((await openRouterSend(or.send)(CHAT, request())).status, status);
    assert.deepEqual(or.who(), ["main"]);
  }
  const down = async () => { throw new TypeError("fetch failed"); };
  await assert.rejects(openRouterSend(down)(CHAT, request()), /fetch failed/);
  assert.equal(await read("openrouter_key_slot"), undefined);
  assert.equal(mails.length, 0);
});

test("too many calls at once for the balance: waits and asks the main key again", async () => {
  const or = openRouter({ main: (n) => (n === 1 ? crowded() : good()), backup: good });
  assert.ok((await openRouterSend(or.send)(CHAT, request())).ok);
  assert.deepEqual(or.who(), ["main", "main"]);
  assert.equal(await read("openrouter_key_slot"), undefined);
});

test("still too crowded: that one call finishes on the backup, and nothing is swapped", async () => {
  const or = openRouter({ main: () => crowded(), backup: good });
  assert.ok((await openRouterSend(or.send)(CHAT, request())).ok);
  assert.deepEqual(or.who(), ["main", "main", "backup"]);
  assert.equal(await read("openrouter_key_slot"), undefined);
  assert.equal(mails.length, 0);
});

test("both keys empty: the switch stays put, the owners are told once, and nothing bounces", async () => {
  const or = openRouter({ main: noCredit, backup: noCredit });
  const all = await Promise.all([1, 2, 3].map(() => openRouterSend(or.send)(CHAT, request())));
  assert.ok(all.every((r) => r.status === 402));
  assert.match(await all[0].text(), /more credits/, "the caller can still read why");
  assert.equal(or.asked.length, 6);
  assert.equal(await read("openrouter_key_slot"), undefined);
  assert.equal(mails.length, 2);
  assert.match(mails[0].subject, /both/i);
  assert.match(mails[0].text, /same OpenRouter account/);
});

test("the backup runs out after the swap: told once, and it never goes back to the main key", async () => {
  await save("openrouter_key_slot", "backup");
  const or = openRouter({ main: good, backup: noCredit });
  for (let i = 0; i < 3; i++) assert.equal((await openRouterSend(or.send)(CHAT, request(BACKUP))).status, 402);
  assert.deepEqual(or.who(), ["backup", "backup", "backup"]);
  assert.equal(await read("openrouter_key_slot"), "backup");
  assert.equal(mails.length, 2);
  assert.match(mails[0].text, /Swap back to main key/);
  // Nobody asked the main key, so the email mustn't say it is out too.
  assert.match(mails[0].subject, /backup OpenRouter key is out/);
  assert.ok(!/both|neither/i.test(mails[0].subject + mails[0].text.split("\n\n")[0]));
});

test("still empty hours later: one more reminder", async () => {
  const or = openRouter({ main: noCredit, backup: noCredit });
  await openRouterSend(or.send)(CHAT, request());
  await save("openrouter_out_of_credit_at", new Date(Date.now() - 7 * 3600_000).toISOString());
  await openRouterSend(or.send)(CHAT, request());
  assert.equal(mails.length, 4);
});

test("no backup key saved: the call fails as before, and the owners are told", async () => {
  await db.sql`delete from app_settings where key = 'openrouter_api_key_backup'`;
  const or = openRouter({ main: noCredit, backup: good });
  assert.equal((await openRouterSend(or.send)(CHAT, request())).status, 402);
  assert.deepEqual(or.who(), ["main"]);
  assert.equal(await read("openrouter_key_slot"), undefined);
  assert.equal(mails.length, 2);
  assert.match(mails[0].text, /no backup key/i);
});

test("LIVE's own key running out swaps nothing", async () => {
  process.env.LIVE_OPENROUTER_API_KEY = "sk-or-live-own";
  const or = openRouter({ other: noCredit, backup: good });
  assert.equal((await openRouterSend(or.send)(CHAT, request("sk-or-live-own"))).status, 402);
  assert.deepEqual(or.who(), ["other"]);
  assert.equal(await read("openrouter_key_slot"), undefined);
  assert.equal(mails.length, 0);
});

test("a run still holding a key that was replaced goes on with the one in use now", async () => {
  const or = openRouter({ other: noCredit, main: good, backup: good });
  assert.ok((await openRouterSend(or.send)(CHAT, request("sk-or-the-old-main-key"))).ok);
  assert.deepEqual(or.who(), ["other", "main"]);
  assert.equal(await read("openrouter_key_slot"), undefined);
  assert.equal(mails.length, 0);
});

test("a run still holding the empty backup after an owner went back to main goes on with main", async () => {
  await save("openrouter_key_slot", "primary");
  const or = openRouter({ main: good, backup: noCredit });
  assert.ok((await openRouterSend(or.send)(CHAT, request(BACKUP))).ok);
  assert.equal(mails.length, 0);
});

test("the backup gets the same wait when everything lands on it at once", async () => {
  const or = openRouter({ main: noCredit, backup: (n) => (n === 1 ? crowded() : good()) });
  assert.ok((await openRouterSend(or.send)(CHAT, request())).ok);
  assert.deepEqual(or.who(), ["main", "backup", "backup"]);
  assert.equal(await read("openrouter_key_slot"), "backup");
});

test("calls that fail in the very same millisecond still make one alert", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await Promise.all([1, 2, 3, 4].map(() => openRouterSend(openRouter({ main: noCredit, backup: good }).send)(CHAT, request())));
  await alerts.sendOwedKeyAlert();
  assert.equal(mails.length, 2);
  assert.equal(await read("openrouter_key_alert"), undefined);
});

test("an alert whose sender died goes out on a later hourly pass, and not while it is being sent", async () => {
  alerts.useAlertParts({ mailer: () => new Promise(() => {}) });
  openRouterSend(openRouter({ main: noCredit, backup: good }).send)(CHAT, request());
  await new Promise((r) => setTimeout(r, 50));
  const owed = JSON.parse(await read("openrouter_key_alert"));
  assert.ok(owed.sending);
  alerts.useAlertParts({ mailer: async () => async (to, mail) => { mails.push({ to, ...mail }); } });
  await alerts.sendOwedKeyAlert();
  assert.equal(mails.length, 0);
  await save("openrouter_key_alert", JSON.stringify({ ...owed, sending: new Date(Date.now() - 6 * 60_000).toISOString() }));
  await alerts.sendOwedKeyAlert();
  assert.equal(mails.length, 2);
  assert.equal(await read("openrouter_key_alert"), undefined);
});

test("the backup key only ever goes to OpenRouter", async () => {
  const or = openRouter({ main: noCredit, backup: good });
  for (const url of ["https://hermes.example.com/v1/chat/completions", "https://openrouter.ai.example.com/api", "http://openrouter.ai/api"]) {
    assert.equal((await openRouterSend(or.send)(url, request())).status, 402);
  }
  assert.deepEqual(or.who(), ["main", "main", "main"]);
});

test("the backup breaking down mid-swap still moves the switch: the main key is empty either way", async () => {
  const or = openRouter({ main: noCredit, backup: () => { throw new TypeError("fetch failed"); } });
  await assert.rejects(openRouterSend(or.send)(CHAT, request()), /fetch failed/);
  assert.equal(await read("openrouter_key_slot"), "backup");
  assert.equal(mails.length, 2);
});

test("an email that can't go out never costs the call, and goes out on the next hourly pass", async () => {
  mailWorks = false;
  const or = openRouter({ main: noCredit, backup: good });
  assert.ok((await openRouterSend(or.send)(CHAT, request())).ok);
  assert.ok(await read("openrouter_key_alert"));
  mailWorks = true;
  await alerts.sendOwedKeyAlert();
  assert.equal(mails.length, 2);
  await alerts.sendOwedKeyAlert();
  assert.equal(mails.length, 2);
});

test("one owner's bad address doesn't stop the other's email or send theirs twice", async () => {
  const got = [];
  let bad = true;
  alerts.useAlertParts({
    mailer: async () => async (to) => { if (bad && to.startsWith("one")) throw new Error("bounced"); got.push(to); },
    fetchImpl: async () => { throw new Error("no usage"); },
  });
  await openRouterSend(openRouter({ main: noCredit, backup: good }).send)(CHAT, request());
  assert.deepEqual(got, ["two@example.com"]);
  bad = false;
  await alerts.sendOwedKeyAlert();
  assert.deepEqual(got, ["two@example.com", "one@example.com"]);
});

test("an ordinary AI job, a free-model job and LIVE all go through it", async () => {
  for (const [job, model] of [["writer", "deepseek/deepseek-v4.1-flash"], ["council", "z-ai/glm-5.3:free"], ["live", "z-ai/glm-5.3:free"]]) {
    await db.sql`delete from app_settings where key = 'openrouter_key_slot'`;
    const or = openRouter({ main: noCredit, backup: good });
    const res = await llmFetch(job, { ...request(), body: JSON.stringify({ model, messages: [] }) }, { send: or.send, route: null });
    assert.ok(res.ok, job);
    assert.deepEqual(or.who(), ["main", "backup"], job);
  }
});

test("an owner who tops up and swaps back isn't overruled by a slow call from before", async () => {
  const or = openRouter({
    main: noCredit,
    backup: async () => {
      // Meanwhile another call moved the switch, and the owner moved it back.
      await db.sql`insert into app_settings (key, value, updated_at) values ('openrouter_key_slot', 'primary', strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
      return good();
    },
  });
  await new Promise((r) => setTimeout(r, 5));
  assert.ok((await openRouterSend(or.send)(CHAT, request())).ok);
  assert.equal(await read("openrouter_key_slot"), "primary");
  assert.equal(mails.length, 0);
});

test("a look-up, a cover, a voice, the decider and the daily check ask with the backup behind them", () => {
  const urls = /https:\/\/openrouter\.ai\/api\/v1\/(?!key)|\b(OPENROUTER_CHAT_URL|DECISIONS_URL|KOKORO_URL)\b/;
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  let calls = 0;
  for (const f of ["lib", "app", "components"].flatMap(walk)) {
    const src = readFileSync(f, "utf8");
    const wrapped = /const send = openRouterSend\(/.test(src);
    for (const line of src.split("\n")) {
      if (!urls.test(line) || /^\s*(\/\/|\*|import |export (const|\{))/.test(line)) continue;
      calls++;
      assert.ok(/openRouterSend\(/.test(line) || (wrapped && /\bsend\((OPENROUTER_CHAT_URL|"https)/.test(line)), `${f} calls OpenRouter with no backup key behind it: ${line.trim()}`);
    }
  }
  assert.ok(calls >= 9, String(calls));
});

test("the hourly pass sends an alert that is still owed", () => {
  assert.match(readFileSync("app/api/cron/dispatch/route.ts", "utf8"), /await sendOwedKeyAlert\(\)/);
});

test("LIVE keeps its own key when the website swaps by itself, and gives it up when an owner swaps", async () => {
  process.env.LIVE_OPENROUTER_API_KEY = "sk-or-live-own";
  const { channelChat } = require("../lib/live-channel-runtime.ts");
  const { status } = require("../lib/live-providers.ts");
  const real = globalThis.fetch;
  const used = [];
  globalThis.fetch = async (_url, init) => { used.push(new Headers(init.headers).get("authorization")); return good(); };
  try {
    await save("openrouter_key_slot", "backup");
    await save("openrouter_key_slot_changed_by", "auto");
    await (await channelChat())("x/y", "s", "u");
    assert.equal((await status()).sources.agent, "LIVE environment");
    await save("openrouter_key_slot_changed_by", "owner");
    await (await channelChat())("x/y", "s", "u");
    assert.equal((await status()).sources.agent, "Backup OpenRouter key");
    delete process.env.LIVE_OPENROUTER_API_KEY;
    await save("openrouter_key_slot_changed_by", "auto");
    await (await channelChat())("x/y", "s", "u");
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(used, ["Bearer sk-or-live-own", `Bearer ${BACKUP}`, `Bearer ${BACKUP}`]);
});
