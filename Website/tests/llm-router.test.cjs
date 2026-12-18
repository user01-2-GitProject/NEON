const test = require("node:test");
const assert = require("node:assert/strict");
const { sql, useDriver } = require("../lib/db.ts");
const { createSqliteClient } = require("../lib/db-sqlite.ts");
const { setSettings } = require("../lib/settings.ts");
const router = require("../lib/llm-router.ts");

const orInit = (extra = {}) => ({
  method: "POST",
  headers: { Authorization: "Bearer or-key", "Content-Type": "application/json" },
  body: JSON.stringify({ model: "google/gemma-4-31b-it:free", max_tokens: 50, messages: [], ...extra }),
});
const ok = (text) => new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 });
const route = {
  url: "https://hermes.example.com/v1/chat/completions",
  apiKey: "hermes-key",
  accessId: "id.access",
  accessSecret: "access-secret",
  model: "quill",
  timeoutMs: 5000,
};

test("hermesChatUrl only accepts https and fills in the chat path", () => {
  assert.equal(router.hermesChatUrl("https://h.example.com"), "https://h.example.com/v1/chat/completions");
  assert.equal(router.hermesChatUrl("https://h.example.com/v1/"), "https://h.example.com/v1/chat/completions");
  assert.equal(router.hermesChatUrl("https://h.example.com/p/quill/v1/chat/completions"), "https://h.example.com/p/quill/v1/chat/completions");
  assert.equal(router.hermesChatUrl("http://h.example.com"), null);
  assert.equal(router.hermesChatUrl("https://user:pw@h.example.com"), null);
  assert.equal(router.hermesChatUrl("not a url"), null);
  assert.equal(router.hermesChatUrl(""), null);
});

test("no Hermes route: the request goes to OpenRouter untouched", async () => {
  const calls = [];
  const res = await router.llmFetch("qa", orInit(), { route: null, send: async (u, i) => (calls.push([u, i]), ok("hi")) });
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], router.OPENROUTER_CHAT_URL);
  assert.equal(calls[0][1].headers.Authorization, "Bearer or-key");
});

test("Hermes route: Hermes gets the request with its own key, Access headers and model", async () => {
  const calls = [];
  const res = await router.llmFetch("factcheck", orInit({ provider: { sort: "price" } }), {
    route,
    send: async (u, i) => (calls.push([u, i]), ok("from hermes")),
  });
  assert.equal((await res.json()).choices[0].message.content, "from hermes");
  assert.equal(calls.length, 1);
  const [url, init] = calls[0];
  assert.equal(url, route.url);
  assert.equal(init.headers.Authorization, "Bearer hermes-key");
  assert.equal(init.headers["CF-Access-Client-Id"], "id.access");
  assert.equal(init.headers["CF-Access-Client-Secret"], "access-secret");
  const body = JSON.parse(init.body);
  assert.equal(body.model, "quill");
  assert.equal(body.provider, undefined);
  assert.ok(init.signal, "Hermes try has its own timeout");
  assert.equal(JSON.stringify(init).includes("or-key"), false, "OpenRouter key never goes to Hermes");
});

test("Hermes fails or errors: the same request falls back to OpenRouter", async () => {
  for (const hermes of [async () => new Response("down", { status: 502 }), async () => { throw new Error("ECONNREFUSED"); }]) {
    const urls = [];
    const res = await router.llmFetch("writer", orInit(), {
      route,
      timeoutMs: 1000,
      send: async (u, i) => {
        urls.push(u);
        return u === route.url ? hermes() : ok("from openrouter");
      },
    });
    assert.deepEqual(urls, [route.url, router.OPENROUTER_CHAT_URL]);
    assert.equal((await res.json()).choices[0].message.content, "from openrouter");
  }
});

test("web search requests always stay on OpenRouter", async () => {
  const urls = [];
  await router.llmFetch("council", orInit({ plugins: [{ id: "web" }] }), { route, send: async (u) => (urls.push(u), ok("x")) });
  assert.deepEqual(urls, [router.OPENROUTER_CHAT_URL]);
});

test("Settings: keys are sealed, per-job routing is read back, bad input is refused", async (t) => {
  const prev = process.env.LIVE_KEY_SECRET;
  t.after(() => (prev === undefined ? delete process.env.LIVE_KEY_SECRET : (process.env.LIVE_KEY_SECRET = prev)));
  useDriver(createSqliteClient(":memory:"));

  delete process.env.LIVE_KEY_SECRET;
  await assert.rejects(router.hermesSettingsUpdates({ api_key: "secret-hermes-key" }), /LIVE_KEY_SECRET/);
  process.env.LIVE_KEY_SECRET = "temporary-test-secret-do-not-use-in-real-deployments";
  await assert.rejects(router.hermesSettingsUpdates({ base_url: "http://insecure.example.com" }), /https/);
  await assert.rejects(router.hermesSettingsUpdates({ timeout_s: 1 }), /between 5 and 600/);

  await setSettings(await router.hermesSettingsUpdates({
    base_url: "https://hermes.example.com",
    api_key: "secret-hermes-key",
    access_id: "abc.access",
    access_secret: "secret-access",
    model: "quill",
    timeout_s: 90,
    jobs: [{ id: "factcheck", on: true }, { id: "live", on: true, model: "local-llama" }, { id: "nope", on: true }],
  }));

  const raw = JSON.stringify(await sql`select * from app_settings`);
  assert.equal(raw.includes("secret-hermes-key"), false);
  assert.equal(raw.includes("secret-access"), false);

  const view = await router.hermesSettingsView();
  assert.equal(JSON.stringify(view).includes("secret-hermes-key"), false);
  assert.equal(view.key_set, true);
  assert.equal(view.url_ok, true);
  assert.deepEqual(view.jobs.filter((j) => j.on).map((j) => j.id), ["factcheck", "live"]);

  assert.equal(await router.resolveHermesRoute("writer"), null);
  const fc = await router.resolveHermesRoute("factcheck");
  assert.equal(fc.apiKey, "secret-hermes-key");
  assert.equal(fc.accessSecret, "secret-access");
  assert.equal(fc.model, "quill");
  assert.equal(fc.timeoutMs, 90_000);
  assert.equal((await router.resolveHermesRoute("live")).model, "local-llama");

  // A changed server secret can't open the key: stay on OpenRouter, don't crash.
  process.env.LIVE_KEY_SECRET = "a-different-secret-that-is-long-enough-1234";
  assert.equal(await router.resolveHermesRoute("factcheck"), null);
});
