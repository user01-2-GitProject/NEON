const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

const { CASTING_VOICES } = require("../lib/four-questions.ts");
const voices = require("../lib/voices.ts");

function load({ fail = false } = {}) {
  const kept = new Map();
  const read = [];
  const modules = {
    "next/server": { NextResponse: { json: (b, init) => Response.json(b, init) } },
    "@/lib/errors": { sanitizeError: () => "" },
    "@/lib/four-questions": { CASTING_VOICES },
    "@/lib/preview": { voiceSampleLine: () => "Hi. This is how I'd sound." },
    "@/lib/storage": { getStorage: () => ({ getLiveTurn: async (k) => kept.get(k) ?? null, putLiveTurn: async (k, bytes, contentType) => void kept.set(k, { bytes, contentType }) }) },
    "@/lib/tts": { synthesize: async (text, voice) => { read.push([text, voice]); if (fail) throw new Error("down"); return { audio: Buffer.from("0123456789"), contentType: "audio/mpeg" }; } },
    "@/lib/voices": voices,
  };
  const js = ts.transpileModule(readFileSync("app/api/voices/sample/route.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("require", "exports", js)((name) => modules[name] ?? assert.fail(`unexpected import ${name}`), exports);
  const get = (voice, headers) => exports.GET(new Request(`https://app.test/api/voices/sample?voice=${encodeURIComponent(voice)}`, { headers }));
  return { get, read, kept };
}

test("each free voice is read once, in the same words, then replayed", async () => {
  const { get, read, kept } = load();
  await Promise.all([get(CASTING_VOICES[0].id), get(CASTING_VOICES[0].id)]);
  for (const v of CASTING_VOICES) assert.equal((await get(v.id)).status, 200);
  for (const v of CASTING_VOICES) assert.equal(await (await get(v.id)).text(), "0123456789");
  assert.equal(read.length, CASTING_VOICES.length);
  assert.equal(new Set(read.map(([text]) => text)).size, 1);
  assert.equal(kept.size, CASTING_VOICES.length);
});

test("no sample of Sterling's voice, a paid voice, Kokoro or a clone", async () => {
  const { get, read } = load();
  for (const id of ["edge:en-GB-RyanNeural", "en-GB-RyanNeural", "openai:onyx", "kokoro:am_adam", "fish:abc", "clone:abc", ""]) assert.equal((await get(id)).status, 404, id);
  assert.equal(read.length, 0);
});

test("a part of the clip can be asked for, and a failure isn't kept", async () => {
  const part = await load().get(CASTING_VOICES[0].id, { range: "bytes=2-4" });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 2-4/10");
  assert.equal(await part.text(), "234");
  const down = load({ fail: true });
  assert.equal((await down.get(CASTING_VOICES[0].id)).status, 502);
  assert.equal(down.kept.size, 0);
});
