const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function load(path, modules) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => modules[name], exports);
  return exports;
}

test("speakTurn applies show pronunciation, stores mp3, and marks audio ready", async () => {
  const calls = [];
  const db = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    if (/select t\.session_id/.test(text)) return [{ session_id: "s1", show_id: "show1", text: "N.E.O.N.", audio_status: "pending", participant_voice: "edge:en-US-AvaNeural", show_voice: "alloy" }];
    if (/from show_pronunciations/.test(text)) return [{ term: "N.E.O.N.", pronunciation: "Neon" }];
    return [];
  };
  const saved = [];
  const spoken = [];
  const { speakTurn } = load("lib/live-voice.ts", {
    "@/lib/db": { sql: db },
    "@/lib/pronounce": { applyPronunciations: (text) => text.replace("N.E.O.N.", "Neon") },
    "@/lib/storage": { getStorage: () => ({}) },
    "@/lib/tts": { synthesize: async (text, voice) => { spoken.push({ text, voice }); return { audio: Buffer.from("mp3"), contentType: "audio/mpeg" }; } },
    "@/lib/settings": { resolveTtsConfig: async () => ({ provider: "openai", openAiVoice: "alloy" }) },
    "@/lib/request-timeout": { withRequestTimeout: (_label, fn) => fn() },
    "@/lib/voices": { DEFAULT_EDGE_VOICE: "en-US-AndrewNeural" },
  });
  const ok = await speakTurn("t1", {
    db,
    storage: { putLiveTurn: async (...args) => saved.push(args) },
    speak: async (...args) => { spoken.push(args); return { audio: Buffer.from("mp3"), contentType: "audio/mpeg" }; },
    defaultVoice: async () => "alloy",
  });
  assert.equal(ok, true);
  assert.deepEqual(spoken, [["Neon", "edge:en-US-AvaNeural", null, { showId: "show1" }]]);
  assert.equal(saved[0][0], "t1");
  assert.equal(saved[0][1].toString(), "mp3");
  assert.match(calls.at(-1).text, /audio_status = 'ready'/);
  assert.deepEqual(calls.at(-1).values, ["/api/live/turns/t1/audio", 3, "edge:en-US-AvaNeural", "t1"]);
});

test("speakTurn records failures without losing the text turn", async () => {
  const updates = [];
  const db = async (strings) => {
    const text = strings.join("?");
    updates.push(text);
    if (/select t\.session_id/.test(text)) return [{ session_id: "s1", show_id: null, text: "hello", audio_status: "pending", participant_voice: null, show_voice: null }];
    return [];
  };
  const { speakTurn } = load("lib/live-voice.ts", {
    "@/lib/db": { sql: db }, "@/lib/pronounce": { applyPronunciations: (text) => text },
    "@/lib/storage": { getStorage: () => ({}) }, "@/lib/tts": { synthesize: async () => { throw new Error("tts down"); } },
    "@/lib/settings": { resolveTtsConfig: async () => ({ provider: "openai", openAiVoice: "alloy" }) },
    "@/lib/request-timeout": { withRequestTimeout: (_label, fn) => fn() }, "@/lib/voices": { DEFAULT_EDGE_VOICE: "en-US-AndrewNeural" },
  });
  const result = await speakTurn("t2", {
    db, storage: { putLiveTurn: async () => {} }, speak: async () => { throw new Error("tts down"); }, defaultVoice: async () => "alloy",
  });
  assert.equal(result, false);
  assert.match(updates.at(-1), /audio_status = 'failed'/);
});

test("speech POST returns text immediately and schedules TTS after response", async () => {
  const { POST } = load("app/api/live/[id]/turns/route.ts", {
    "next/server": { NextResponse: { json: (data, init) => Response.json(data, init) }, after: (fn) => { scheduled.push(fn); } },
    "@/lib/db": { sql: async (strings) => /select p\.id/.test(strings.join("?")) ? [{ id: "p1", role: "host", muted: false, removed: false, left_at: null, status: "live", cooling_down: false }] : [{ id: "turn1", seq: 3 }] },
    "@/lib/live": { checkTurn: (body) => body, getSession: async () => ({}), listTurns: async () => [], postTurn: async () => ({ id: "turn1", seq: 3 }) },
    "@/lib/live-http": { liveRoute: async (_req, _opts, handler) => handler({ userId: "u1", tokenId: null }) },
    "@/lib/live-voice": { speakTurn: async (id) => spoken.push(id) },
    "@/lib/live-channel": { isChannelSession: async () => false, makeRoomForReply: async () => {}, holdUnready: async () => {}, claimVoicing: async () => true },
    "@/lib/live-channel-runtime": { startChannel: async () => {} },
    "@/lib/live-agents": { resolveAgentChat: async () => null, runLiveAgents: async () => [] },
  });
  const spoken = []; const scheduled = [];
  const response = await POST(new Request("https://app.test", { method: "POST", body: JSON.stringify({ kind: "speech", text: "hello" }) }), { params: Promise.resolve({ id: "s1" }) });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { seq: 3 });
  assert.equal(spoken.length, 0);
  await scheduled[0]();
  assert.deepEqual(spoken, ["turn1"]);
  // Not the NEON Live channel: no host reply, but the owner's AI guests get a tick.
  assert.equal(scheduled.length, 2);
  await scheduled[1]();
  assert.deepEqual(spoken, ["turn1"]); // no agents in this room, so nothing new to voice
});

test("speaking on the NEON Live channel makes the hosts answer", async () => {
  const scheduled = []; const calls = [];
  const { POST } = load("app/api/live/[id]/turns/route.ts", {
    "next/server": { NextResponse: { json: (data, init) => Response.json(data, init) }, after: (fn) => { scheduled.push(fn); } },
    "@/lib/db": { sql: async () => [] },
    "@/lib/live": { checkTurn: (body) => body, getSession: async () => ({}), listTurns: async () => [], postTurn: async () => ({ id: "turn1", seq: 3 }) },
    "@/lib/live-http": { liveRoute: async (_req, _opts, handler) => handler({ userId: "u1", tokenId: null }) },
    "@/lib/live-voice": { speakTurn: async () => {} },
    "@/lib/live-channel": { isChannelSession: async () => true, makeRoomForReply: async (_db, id) => calls.push(["room", id]), holdUnready: async () => {} },
    "@/lib/live-channel-runtime": { startChannel: async (opts) => calls.push(["run", opts.force]) },
  });
  const response = await POST(new Request("https://app.test", { method: "POST", body: JSON.stringify({ kind: "speech", text: "hi hosts" }) }), { params: Promise.resolve({ id: "chan" }) });
  assert.equal(response.status, 201);
  assert.equal(scheduled.length, 2);
  await scheduled[1]();
  assert.deepEqual(calls, [["room", "chan"], ["run", true]]);
});

test("speak retry schedules only turns matching the caller and returns accepted", async () => {
  const scheduled = []; const updated = [];
  const { POST } = load("app/api/live/[id]/speak/route.ts", {
    "next/server": { NextResponse: { json: (data, init) => Response.json(data, init) }, after: (fn) => scheduled.push(fn) },
    "@/lib/db": { sql: async (strings, ...values) => { updated.push({ text: strings.join("?"), values }); return updated.length === 1 ? [{ id: "t1", audio_status: "failed" }] : [{ id: "t1" }]; } },
    "@/lib/live": { LiveError: class LiveError extends Error {}, UUID_RE: /^[0-9a-f-]{36}$/i },
    "@/lib/live-http": { liveRoute: async (_req, _opts, handler) => handler({ userId: "u1", tokenId: null }) },
    "@/lib/live-voice": { speakTurn: async () => {} },
  });
  const response = await POST(new Request("https://app.test", { method: "POST", body: JSON.stringify({ turn_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }) }), { params: Promise.resolve({ id: "s1" }) });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { accepted: true });
  assert.match(updated[0].text, /p\.user_id = \?/);
  assert.match(updated[1].text, /audio_status = 'failed'/);
  assert.equal(scheduled.length, 1);
});

test("repeating a retry for a pending turn does not launch another synthesis", async () => {
  let reads = 0; const scheduled = [];
  const { POST } = load("app/api/live/[id]/speak/route.ts", {
    "next/server": { NextResponse: { json: (data, init) => Response.json(data, init) }, after: (fn) => scheduled.push(fn) },
    "@/lib/db": { sql: async () => { reads++; return [{ id: "t1", audio_status: "pending" }]; } },
    "@/lib/live": { LiveError: class LiveError extends Error {}, UUID_RE: /^[0-9a-f-]{36}$/i },
    "@/lib/live-http": { liveRoute: async (_req, _opts, handler) => handler({ userId: "u1", tokenId: null }) },
    "@/lib/live-voice": { speakTurn: async () => {} },
  });
  const response = await POST(new Request("https://app.test", { method: "POST", body: JSON.stringify({ turn_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }) }), { params: Promise.resolve({ id: "s1" }) });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { accepted: true, audio_status: "pending" });
  assert.equal(reads, 1);
  assert.equal(scheduled.length, 0);
});
