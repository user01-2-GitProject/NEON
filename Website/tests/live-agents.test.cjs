const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Transpile lib/live-agents.ts and run it with its server imports swapped for
// test doubles (same loader as tests/voice-settings.test.cjs).
function load(modules) {
  const compiled = ts.transpileModule(readFileSync("lib/live-agents.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (!(name in modules)) throw new Error(`unexpected import ${name}`);
    return modules[name];
  }, exports);
  return exports;
}

class FakeLiveError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// A fake database behind the sql tag, matching the queries the agent loop makes.
function fakeDb({ agents = [], turns = [] } = {}) {
  const state = { agents, turns, inserted: [], updates: [] };
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    if (/from live_agents a join live_participants p/.test(text)) return state.agents;
    if (/from live_turns t join live_participants p/.test(text)) {
      const [, lastSeq, participantId, limit] = values;
      return state.turns
        .filter((t) => t.seq > Number(lastSeq) && t.participant_id !== participantId)
        .sort((a, b) => b.seq - a.seq)
        .slice(0, Number(limit));
    }
    if (/insert into live_turns/.test(text)) {
      const [sessionId, participantId, line] = values;
      const id = `turn-${state.inserted.length + 1}`;
      state.inserted.push({ id, sessionId, participantId, text: line });
      return [{ id }];
    }
    if (/update live_agents/.test(text) && /last_seq/.test(text)) {
      state.updates.push({ agentId: values[1], lastSeq: Number(values[0]) });
      return [];
    }
    if (/update live_agents/.test(text) && /last_reply_at/.test(text)) {
      state.updates.push({ agentId: values[0], backoff: true });
      return [];
    }
    throw new Error(`unexpected sql: ${text}`);
  };
  return { sql, state };
}

function loadAgents(db, overrides = {}) {
  return load({
    "@/lib/db": { sql: db.sql },
    "@/lib/live": { LiveError: FakeLiveError },
    "@/lib/request-timeout": { fetchWithTimeout: (url, init, _label, fetchImpl) => fetchImpl(url, init) },
    "@/lib/settings": {
      SETTING_KEYS: { assemblyAiApiKey: "assemblyai_api_key", openAiTtsApiKey: "openai_tts_api_key" },
      getSettings: async () => ({}),
    },
    ...overrides,
  });
}

const T0 = Date.parse("2026-12-10T12:00:00Z");

const agent = (over = {}) => ({
  id: "a1",
  participant_id: "p1",
  display_name: "Cohost",
  provider: "openai",
  model: "gpt-4o-mini",
  voice: null,
  persona: "Dry and curious.",
  enabled: true,
  last_seq: 0,
  last_reply_at: null,
  created_at: "2026-12-10T00:00:00Z",
  ...over,
});

const turn = (seq, participantId, text, speaker = "Sam") => ({ seq, participant_id: participantId, text, speaker });

test("checkNewAgent validates the add-agent body", () => {
  const mod = loadAgents(fakeDb());
  assert.deepEqual(mod.checkNewAgent({ display_name: " Cohost ", provider: "assemblyai", model: " qwen3.5-4b-32k-fast ", voice: " assemblyai:aai-kyla ", persona: " Warm. " }), {
    display_name: "Cohost", provider: "assemblyai", model: "qwen3.5-4b-32k-fast", voice: "assemblyai:aai-kyla", persona: "Warm.",
  });
  for (const bad of [
    null,
    { provider: "openai", model: "m" },
    { display_name: "x".repeat(41), provider: "openai", model: "m" },
    { display_name: "A", provider: "nope", model: "m" },
    { display_name: "A", provider: "openai", model: "" },
    { display_name: "A", provider: "openai", model: "has space" },
    { display_name: "A", provider: "openai", model: "m", voice: "has space" },
    { display_name: "A", provider: "openai", model: "m", persona: "x".repeat(2001) },
  ]) {
    assert.ok("error" in mod.checkNewAgent(bad), JSON.stringify(bad));
  }
});

test("buildAgentPrompt carries the persona and the transcript", () => {
  const mod = loadAgents(fakeDb());
  const p = mod.buildAgentPrompt({ display_name: "Cohost", persona: "A grumpy historian." }, [
    { speaker: "Sam", text: "What year was that?" },
    { speaker: "Rex", text: "Good question." },
  ]);
  assert.match(p.system, /Cohost/);
  assert.match(p.system, /grumpy historian/);
  assert.match(p.user, /Sam: What year was that\?/);
  assert.match(p.user, /Rex: Good question\./);
});

test("cleanAgentReply strips the name prefix and markdown, and caps the length", () => {
  const mod = loadAgents(fakeDb());
  assert.equal(mod.cleanAgentReply('  Cohost: **Hello** there. ', "Cohost"), "Hello there.");
  assert.equal(mod.cleanAgentReply('"A quote."', "Cohost"), "A quote.");
  assert.equal(mod.cleanAgentReply("   ", "Cohost"), null);
  assert.equal(mod.cleanAgentReply(null, "Cohost"), null);
  assert.equal(mod.cleanAgentReply("x".repeat(500), "Cohost").length, mod.AGENT_REPLY_MAX);
});

test("runLiveAgents answers the newest turns, then advances the cursor", async () => {
  const db = fakeDb({ agents: [agent()], turns: [turn(3, "p2", "Anyone here?"), turn(4, "p2", "Hello?")] });
  const mod = loadAgents(db);
  let asked = null;
  const posted = await mod.runLiveAgents("s1", async () => async (model, system, user) => { asked = { model, system, user }; return "Cohost: I'm here. What's up?"; }, { db: db.sql, now: () => T0 });
  assert.deepEqual(posted, ["turn-1"]);
  assert.equal(db.state.inserted[0].participantId, "p1");
  assert.equal(db.state.inserted[0].text, "I'm here. What's up?");
  assert.equal(asked.model, "gpt-4o-mini");
  assert.deepEqual(db.state.updates, [{ agentId: "a1", lastSeq: 4 }]);
});

test("runLiveAgents stays quiet during the cooldown or when nothing is new", async () => {
  const cooling = fakeDb({ agents: [agent({ last_reply_at: new Date(T0 - 1000).toISOString() })], turns: [turn(1, "p2", "Hi")] });
  const mod = loadAgents(cooling);
  let calls = 0;
  assert.deepEqual(await mod.runLiveAgents("s1", async () => { calls += 1; return async () => "Hi."; }, { db: cooling.sql, now: () => T0 }), []);
  assert.equal(calls, 0);

  const quiet = fakeDb({ agents: [agent({ last_seq: 9 })], turns: [turn(1, "p2", "Old")] });
  const mod2 = loadAgents(quiet);
  assert.deepEqual(await mod2.runLiveAgents("s1", async () => { calls += 1; return async () => "Hi."; }, { db: quiet.sql, now: () => T0 }), []);
  assert.equal(calls, 0);
});

test("runLiveAgents leaves the cursor alone when the provider has no key", async () => {
  const db = fakeDb({ agents: [agent()], turns: [turn(1, "p2", "Hi")] });
  const mod = loadAgents(db);
  assert.deepEqual(await mod.runLiveAgents("s1", async () => null, { db: db.sql, now: () => T0 }), []);
  assert.deepEqual(db.state.updates, []);
});

test("one agent's failure doesn't stop the next one", async () => {
  const db = fakeDb({ agents: [agent(), agent({ id: "a2", participant_id: "p2", display_name: "Second", provider: "assemblyai" })], turns: [turn(1, "p3", "Hi")] });
  const mod = loadAgents(db);
  const posted = await mod.runLiveAgents("s1", async (provider) => {
    if (provider === "openai") throw new Error("provider down");
    return async () => "Still here.";
  }, { db: db.sql, now: () => T0, log: () => {} });
  assert.deepEqual(posted, ["turn-1"]);
  // The failure backs off instead of retrying on every pass.
  assert.deepEqual(db.state.updates, [{ agentId: "a1", backoff: true }, { agentId: "a2", lastSeq: 1 }]);
});

test("openAiCompatibleAgentChat sends the chat request and reads the reply", async () => {
  const mod = loadAgents(fakeDb());
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ choices: [{ message: { content: " Hello. " } }] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const chat = mod.openAiCompatibleAgentChat(mod.LIVE_AGENT_ENDPOINTS.assemblyai, "key-1", fakeFetch);
  assert.equal(await chat("m1", "sys", "usr"), "Hello.");
  assert.equal(calls[0].url, "https://llm-gateway.assemblyai.com/v1/chat/completions");
  assert.equal(calls[0].init.headers.Authorization, "Bearer key-1");
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, "m1");
  assert.deepEqual(body.messages, [{ role: "system", content: "sys" }, { role: "user", content: "usr" }]);
});

test("openAiCompatibleAgentChat reports provider errors", async () => {
  const mod = loadAgents(fakeDb());
  const chat = mod.openAiCompatibleAgentChat(mod.LIVE_AGENT_ENDPOINTS.openai, "key-1", async () => new Response("slow down", { status: 429 }));
  await assert.rejects(chat("m1", "sys", "usr"), /Live agent chat failed \(429\): slow down/);
});

test("resolveAgentChat uses each provider's own key", async () => {
  const mod = loadAgents(fakeDb());
  assert.ok(await mod.resolveAgentChat("assemblyai", { assemblyai_api_key: "aai-key" }, {}));
  assert.ok(await mod.resolveAgentChat("openai", {}, { OPENAI_API_KEY: "sk-env" }));
  assert.equal(await mod.resolveAgentChat("openai", {}, {}), null);
  assert.equal(await mod.resolveAgentChat("assemblyai", {}, {}), null);
});
