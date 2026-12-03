const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Load the narrate route with its collaborators mocked, the same way
// tests/episode-splice-route.test.cjs loads the splice route.
function load(path, modules) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (name in modules) return modules[name];
    if (name.startsWith("node:")) return require(name);
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return exports;
}

const EPISODE = {
  id: "ep-1",
  show_id: "show-1",
  script: "Hello world.",
  audio_url: null,
  voice_id: "voice-7",
  hosts: null,
  hold_for_council: false,
};

function harness({ failVoice = false } = {}) {
  const calls = { put: [], sanitize: [] };
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    if (/from episodes e join shows s/.test(text)) return [EPISODE];
    if (/from show_pronunciations/.test(text)) return [];
    if (/update episodes set/.test(text)) return [{ ...EPISODE, audio_url: "/api/episodes/ep-1/audio" }];
    throw new Error(`unexpected query: ${text}`);
  };
  const modules = {
    "next/server": { NextResponse: { json: (data, init) => Response.json(data, init) } },
    "@/lib/db": { sql },
    "@/lib/errors": {
      sanitizeError: (err, context) => {
        calls.sanitize.push({ err, context });
        return "Something went wrong on our end. Try again in a minute.";
      },
    },
    "@/lib/generate": { friendlyVoiceError: (err) => `voice: ${err.message}` },
    "@/lib/pronounce": { applyPronunciations: (s) => s },
    "@/lib/storage": {
      getStorage: () => ({
        put: async (key) => calls.put.push(key),
        url: (key) => `/api/episodes/${key}/audio`,
      }),
    },
    "@/lib/tts": {
      synthesize: async () => {
        if (failVoice) throw new Error("no key");
        return { audio: Buffer.from("spoken-audio"), contentType: "audio/mpeg" };
      },
    },
  };
  return { route: load("app/api/episodes/[id]/narrate/route.ts", modules).POST, calls };
}

const ctx = { params: Promise.resolve({ id: "ep-1" }) };
const post = (body = {}) =>
  new Request("https://app.test/api/episodes/ep-1/narrate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

test("a TTS failure reports to sanitizeError (Sentry) and keeps the friendly 502", async () => {
  const { route, calls } = harness({ failVoice: true });
  const res = await route(post(), ctx);
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /voice: no key/);
  assert.equal(calls.put.length, 0);
  // Without this call the failure would be console-only: the client gets a
  // friendly JSON error, which readJson surfaces without a Sentry capture.
  assert.deepEqual(
    calls.sanitize.map((c) => c.context),
    ["episode narrate"],
  );
  assert.equal(calls.sanitize[0].err.message, "no key");
});

test("a successful narration stores audio and reports nothing", async () => {
  const { route, calls } = harness();
  const res = await route(post(), ctx);
  assert.equal(res.status, 200);
  assert.deepEqual(calls.put, ["ep-1"]);
  assert.deepEqual(calls.sanitize, []);
});
