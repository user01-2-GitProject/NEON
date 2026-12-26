// Episode audio uploads: only real audio is stored, and the stored type is
// the detected one — never the caller's Content-Type, which used to be kept
// verbatim and served back (a text/html upload would render as a page on
// this origin). Route-level tests prove the upload path enforces it.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const EP = "33333333-3333-4333-8333-333333333333";

// One valid MP3 frame header (MPEG-1 Layer III, 128 kbps, 44.1 kHz).
const MP3_FRAME = Buffer.from([0xff, 0xfb, 0x90, 0x00]);
const MP3_WITH_ID3 = Buffer.concat([
  Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0a]), // "ID3", v2.3, 10-byte tag
  Buffer.alloc(10),
  MP3_FRAME,
]);
const WAV = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE"), Buffer.alloc(4)]);
const M4A = Buffer.concat([Buffer.alloc(4), Buffer.from("ftypM4A "), Buffer.alloc(4)]);
const OGG = Buffer.from("OggSxxxx");
const FLAC = Buffer.from("fLaCxxxx");
const HTML = Buffer.from("<!DOCTYPE html><html><body><script>alert(1)</script></body></html>");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

test("detectAudioType reads the format from magic bytes, not the claim", async () => {
  const { detectAudioType } = await import("../lib/mp3.ts");
  assert.equal(detectAudioType(MP3_FRAME), "audio/mpeg");
  assert.equal(detectAudioType(MP3_WITH_ID3), "audio/mpeg");
  assert.equal(detectAudioType(WAV), "audio/wav");
  assert.equal(detectAudioType(M4A), "audio/mp4");
  assert.equal(detectAudioType(OGG), "audio/ogg");
  assert.equal(detectAudioType(FLAC), "audio/flac");
  assert.equal(detectAudioType(HTML), null);
  assert.equal(detectAudioType(PNG), null);
  assert.equal(detectAudioType(Buffer.from("hello, world")), null);
  // An ID3 tag with no audio frame after it is not an MP3.
  assert.equal(detectAudioType(Buffer.concat([MP3_WITH_ID3.subarray(0, 20), Buffer.from("junkjunk")])), null);
});

test("checkAudioUpload rejects empty, oversized and non-audio uploads", async () => {
  const { checkAudioUpload, AUDIO_UPLOAD_MAX_BYTES } = await import("../lib/mp3.ts");
  assert.match(checkAudioUpload(Buffer.alloc(0)).error, /empty/);
  assert.match(checkAudioUpload(Buffer.alloc(AUDIO_UPLOAD_MAX_BYTES + 1)).error, /100 MB/);
  assert.match(checkAudioUpload(HTML).error, /MP3, WAV, M4A/);
  assert.deepEqual(checkAudioUpload(MP3_FRAME), { contentType: "audio/mpeg" });
  assert.deepEqual(checkAudioUpload(WAV), { contentType: "audio/wav" });
});

test("safeAudioContentType only lets real audio types reach a browser", async () => {
  const { safeAudioContentType } = await import("../lib/mp3.ts");
  assert.equal(safeAudioContentType("audio/mpeg"), "audio/mpeg");
  assert.equal(safeAudioContentType("audio/wav"), "audio/wav");
  assert.equal(safeAudioContentType("text/html"), "audio/mpeg");
  assert.equal(safeAudioContentType("application/javascript"), "audio/mpeg");
  assert.equal(safeAudioContentType(null), "audio/mpeg");
  assert.equal(safeAudioContentType(undefined), "audio/mpeg");
});

// --- Route level: the upload path enforces the check, the GET clamps the type.

function transpile(file) {
  return ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

function loadRoute(modules) {
  const exports = {};
  new Function("require", "exports", transpile("app/api/episodes/[id]/audio/route.ts"))((name) => {
    if (name in modules) return modules[name];
    if (name === "next/server") return require("next/server");
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return exports;
}

function realMp3Module() {
  const exports = {};
  new Function("require", "exports", transpile("lib/mp3.ts"))(() => {
    throw new Error("mp3.ts takes no imports");
  }, exports);
  return exports;
}

function fakeSql(answers) {
  const calls = [];
  const fn = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    for (const [re, rows] of answers) if (re.test(text)) return rows;
    return [];
  };
  fn.calls = calls;
  return fn;
}

function audioRoute({ putCalls, storedType = "audio/mpeg", caller, owned = true } = {}) {
  const sql = fakeSql([
    [/select e\.title, e\.status/, [{ title: "Test episode", status: "published" }]],
    [/from episodes e join shows s/, owned ? [{ id: EP }] : []],
    [/select id from episodes/, [{ id: EP }]],
    [/update episodes/, [{ id: EP, audio_content_type: storedType }]],
  ]);
  return loadRoute({
    "@/auth": { auth: async () => null },
    "@/lib/current-user": { currentCaller: async () => null },
    "@/lib/auth": { runsShows: (c) => (c.role === "owner" && c.ownerApproved === true) || c.role === "staff" },
    "@/lib/require-caller": {
      requireCaller: async () => caller ?? { userId: "owner-1", role: "owner", ownerApproved: true },
    },
    "@/lib/db": { sql },
    "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
    "@/lib/recording-length": require("./helpers/recording-length.cjs"),
    "@/lib/storage": {
      getStorage: () => ({
        put: async (key, bytes, contentType) => putCalls.push({ key, bytes, contentType }),
        info: async () => ({ size: 10, contentType: storedType }),
        read: async () => Buffer.from("0123456789"),
        url: (key) => `/api/episodes/${key}/audio`,
      }),
    },
    "@/lib/errors": { sanitizeError: () => "x" },
    "@/lib/clone-render": { startCloneRender: async () => true },
    "@/lib/script-review": { scriptReview: async () => "passed" },
    "@/lib/mp3": realMp3Module(),
    "@/lib/plays": { recordPlay: async () => {}, startsPlayback: () => true },
  });
}

const params = () => ({ params: Promise.resolve({ id: EP }) });
const url = `https://x/api/episodes/${EP}/audio`;

test("upload rejects an HTML file even when it claims to be audio", async () => {
  const putCalls = [];
  const mod = audioRoute({ putCalls });
  const res = await mod.POST(
    new Request(url, { method: "POST", headers: { "content-type": "text/html" }, body: HTML }),
    params(),
  );
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /MP3, WAV, M4A/);
  assert.equal(putCalls.length, 0);
});

test("upload stores a real MP3 as audio/mpeg, ignoring the caller's type", async () => {
  const putCalls = [];
  const mod = audioRoute({ putCalls });
  const res = await mod.POST(
    new Request(url, { method: "POST", headers: { "content-type": "text/html" }, body: MP3_FRAME }),
    params(),
  );
  assert.equal(res.status, 200);
  assert.equal(putCalls.length, 1);
  assert.equal(putCalls[0].contentType, "audio/mpeg");
  assert.deepEqual(putCalls[0].bytes, MP3_FRAME);
});

test("upload rejects a non-audio multipart file", async () => {
  const putCalls = [];
  const mod = audioRoute({ putCalls });
  const form = new FormData();
  form.set("file", new Blob([HTML], { type: "text/html" }), "evil.html");
  const res = await mod.POST(new Request(url, { method: "POST", body: form }), params());
  assert.equal(res.status, 400);
  assert.equal(putCalls.length, 0);
});

test("an upper-case Application/JSON body from a non-owner is refused, not treated as an upload", async () => {
  const putCalls = [];
  const mod = audioRoute({
    putCalls,
    caller: { userId: "member-1", role: "member", ownerApproved: false },
    owned: false,
  });
  const res = await mod.POST(
    new Request(url, {
      method: "POST",
      headers: { "content-type": "Application/JSON" },
      body: JSON.stringify({ runId: "44444444-4444-4444-8444-444444444444" }),
    }),
    params(),
  );
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /could not be found/);
  assert.equal(putCalls.length, 0);
});

test("a multipart upload from a non-owner is refused", async () => {
  const putCalls = [];
  const mod = audioRoute({
    putCalls,
    caller: { userId: "member-1", role: "member", ownerApproved: false },
    owned: false,
  });
  const form = new FormData();
  form.set("file", new Blob([MP3_FRAME], { type: "audio/mpeg" }), "episode.mp3");
  const res = await mod.POST(new Request(url, { method: "POST", body: form }), params());
  assert.equal(res.status, 404);
  assert.equal(putCalls.length, 0);
});

test("audio GET serves an old text/html row as audio/mpeg", async () => {
  const mod = audioRoute({ storedType: "text/html" });
  const res = await mod.GET(new Request(url), params());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "audio/mpeg");
});
