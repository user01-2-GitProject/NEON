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

// Loads lib/assemblyai.ts with fetch stubbed, keeping the request it made.
function loadClient(fetchImpl) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return fetchImpl(url, init);
  };
  const mod = load("lib/assemblyai.ts", {
    "@/lib/request-timeout": { fetchWithTimeout: (url, init) => globalThis.fetch(url, init) },
  });
  return { mod, calls };
}

async function withClient(fetchImpl, fn) {
  const original = globalThis.fetch;
  try {
    return await fn(loadClient(fetchImpl));
  } finally {
    globalThis.fetch = original;
  }
}

const mp3 = () => new Response(Uint8Array.from([1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg" } });

test("assemblyAiSpeech posts the documented request and returns the mp3 bytes", async () => {
  await withClient(mp3, async ({ mod, calls }) => {
    const audio = await mod.assemblyAiSpeech({
      apiKey: "key-123",
      text: "Hello there.",
      voiceId: "aai-kyla",
      modelId: "assemblyai-tts-1-1",
    });
    assert.deepEqual([...audio], [1, 2, 3]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, mod.ASSEMBLYAI_TTS_URL);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers.Authorization, "key-123");
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      text: "Hello there.",
      encoding: "mp3",
      stream: false,
      voice_id: "aai-kyla",
      model_id: "assemblyai-tts-1-1",
    });
  });
});

test("assemblyAiSpeech leaves unset voice and model out of the body", async () => {
  await withClient(mp3, async ({ mod, calls }) => {
    await mod.assemblyAiSpeech({ apiKey: "key-123", text: "Hi." });
    assert.deepEqual(JSON.parse(calls[0].init.body), { text: "Hi.", encoding: "mp3", stream: false });
  });
});

test("assemblyAiSpeech surfaces AssemblyAI's error code, param and message", async () => {
  const error = () =>
    new Response(JSON.stringify({ code: "voice_not_found", message: "No voice with this ID.", param: "voice_id" }), {
      status: 422,
      headers: { "content-type": "application/json" },
    });
  await withClient(error, async ({ mod }) => {
    await assert.rejects(
      mod.assemblyAiSpeech({ apiKey: "key-123", text: "Hi.", voiceId: "aai-nope" }),
      /AssemblyAI TTS failed \(422\): voice_not_found \(voice_id\): No voice with this ID\./,
    );
  });
});

test("assemblyAiSpeech refuses blank and oversized text before calling AssemblyAI", async () => {
  await withClient(mp3, async ({ mod, calls }) => {
    await assert.rejects(mod.assemblyAiSpeech({ apiKey: "key-123", text: "   " }), /no text to speak/i);
    await assert.rejects(
      mod.assemblyAiSpeech({ apiKey: "key-123", text: "x".repeat(mod.ASSEMBLYAI_MAX_CHARS + 1) }),
      /too long for AssemblyAI/,
    );
    assert.equal(calls.length, 0);
  });
});
