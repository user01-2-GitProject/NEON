const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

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

const estimateDurationSeconds = require("../lib/script-length.ts").estimateSecondsFromWords;
const helpers = load("lib/audio-splice.ts", { "@/lib/tts": { estimateDurationSeconds }, "@/lib/audio-tools": { audioTools: async () => null } });

const EPISODE = {
  id: "ep-1",
  show_id: "show-1",
  script: "It was 30 degrees Celsius. It felt warm. Thanks for listening.",
  audio_url: "/api/episodes/ep-1/audio",
  voice_id: "voice-7",
};

const OWNER = { userId: "owner-1", role: "owner", ownerApproved: true };

function harness({ episode = EPISODE, failVoice = false, failSplice = false, caller = OWNER, canRun = true } = {}) {
  const calls = { sql: [], tts: [], put: [], splice: [], sanitize: [] };
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    calls.sql.push({ text, values });
    if (/from episodes e join shows s/.test(text)) return episode ? [episode] : [];
    if (/from show_pronunciations/.test(text)) return [];
    if (/update runs set/.test(text)) return [];
    if (/update episodes set/.test(text)) return [{ id: "ep-1", script: values[0] }];
    throw new Error(`unexpected query: ${text}`);
  };
  const storage = {
    get: async () => ({ bytes: Buffer.from("original-audio"), contentType: "audio/mpeg" }),
    put: async (key, bytes, type) => calls.put.push({ key, bytes, type }),
    url: (key) => `/api/episodes/${key}/audio`,
  };
  const modules = {
    "next/server": require("next/server"),
    "@/lib/auth": { runsShows: () => canRun },
    "@/lib/require-caller": { requireCaller: async () => caller },
    "@/lib/db": { sql },
    "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
    "@/lib/recording-length": require("./helpers/recording-length.cjs"),
    "@/lib/mp3": require("./helpers/neon-plug.cjs").mp3,
    "@/lib/audio-splice": {
      ...helpers,
      probeMp3Duration: async () => 60,
      spliceAudio: async (args) => {
        calls.splice.push(args);
        if (failSplice) throw new Error("ffmpeg missing");
        return Buffer.from("spliced-audio");
      },
    },
    "@/lib/errors": {
      sanitizeError: (err, context) => {
        calls.sanitize.push({ err, context });
        return `safe: ${err.message}`;
      },
    },
    "@/lib/generate": { friendlyVoiceError: (err) => `voice: ${err.message}` },
    "@/lib/pronounce": { applyPronunciations: (s) => s },
    "@/lib/storage": { getStorage: () => storage },
    "@/lib/voice-stand-in": require("./helpers/no-stand-in.cjs"),
    "@/lib/voices": require("../lib/voices.ts"),
    "@/lib/tts": {
      estimateDurationSeconds,
      synthesize: async (text, voice) => {
        calls.tts.push({ text, voice });
        if (failVoice) throw new Error("no key");
        return { audio: Buffer.from("new-tail"), contentType: "audio/mpeg", provider: "test" };
      },
    },
  };
  return { route: load("app/api/episodes/[id]/splice/route.ts", modules).POST, calls };
}

const ctx = { params: Promise.resolve({ id: "ep-1" }) };
const jsonPost = (body) => new Request("https://app.test/api/episodes/ep-1/splice", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const edited = (from, to) => ({ was: EPISODE.script, script: EPISODE.script.replace(from, to) });

test("a JSON edit re-reads only the tail, flags the stub, and saves audio + script", async () => {
  const { route, calls } = harness();
  const res = await route(jsonPost(edited("It felt warm.", "It felt 30 degrees Celsius.")), ctx);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.stubbed, true);
  assert.equal(data.timingSource, "word-count");
  assert.equal(data.crossfadeSeconds, 0.08);
  assert.equal(data.sentenceIndex, 1);
  assert.ok(Math.abs(data.boundarySeconds - 300 / 11) < 1e-9);
  assert.match(data.note, /estimated by word count/);

  assert.deepEqual(calls.tts, [{ text: "It felt 30 degrees Celsius. Thanks for listening.", voice: "voice-7" }]);
  assert.equal(calls.splice.length, 1);
  assert.ok(Math.abs(calls.splice[0].boundarySeconds - 300 / 11) < 1e-9);
  assert.equal(calls.splice[0].crossfadeSeconds, 0.08);
  assert.equal(calls.splice[0].original.toString(), "original-audio");
  assert.equal(calls.splice[0].replacement.toString(), "new-tail");
  assert.equal(calls.put.length, 1);
  assert.equal(calls.put[0].bytes.toString(), "spliced-audio");

  const update = calls.sql.find((c) => /update episodes set/.test(c.text));
  assert.ok(update);
  assert.equal(update.values[0], "It was 30 degrees Celsius. It felt 30 degrees Celsius. Thanks for listening.");
  assert.equal(update.values[2], Buffer.byteLength("spliced-audio"));
});

test("saving every change at once re-reads one time, from the first change", async () => {
  const { route, calls } = harness();
  const script = "It was 30 degrees Celsius. It felt cool. Thanks for tuning in.";
  assert.equal((await route(jsonPost({ was: EPISODE.script, script }), ctx)).status, 200);
  assert.deepEqual(calls.tts.map((c) => c.text), ["It felt cool. Thanks for tuning in."]);
  assert.equal(calls.sql.find((c) => /update episodes set/.test(c.text)).values[0], script);
});

test("with several hosts the re-read keeps each speaker on their own line", async () => {
  const script = "Ann: Hi. Welcome.\nBob: Thanks.";
  const hosts = [{ name: "Ann", voice: "a" }, { name: "Bob", voice: "b" }];
  const { route, calls } = harness({ episode: { ...EPISODE, script, hosts } });
  await route(jsonPost({ was: script, script: script.replace("Welcome.", "Hello.") }), ctx);
  assert.equal(calls.tts[0].text, "Ann: Hi. Hello.\nBob: Thanks.");
});

test("a transcript that changed meanwhile is not overwritten", async () => {
  const { route, calls } = harness();
  assert.equal((await route(jsonPost({ was: "Older text.", script: "Newer text." }), ctx)).status, 409);
  assert.deepEqual([calls.tts.length, calls.put.length], [0, 0]);
});

test("bad edits and unchanged text never call TTS or storage", async () => {
  const bodies = [
    {},
    { was: EPISODE.script },
    { was: EPISODE.script, script: " " },
    { was: EPISODE.script, script: "x".repeat(300_001) },
    { was: EPISODE.script, script: EPISODE.script },
  ];
  for (const body of bodies) {
    const { route, calls } = harness();
    const res = await route(jsonPost(body), ctx);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
    assert.equal(calls.tts.length, 0);
    assert.equal(calls.splice.length, 0);
    assert.equal(calls.put.length, 0);
  }
});

test("without audio the edit saves the transcript only", async () => {
  const { route, calls } = harness({ episode: { ...EPISODE, audio_url: null } });
  const res = await route(jsonPost(edited("It felt warm.", "It felt cool.")), ctx);
  assert.equal(res.status, 200);
  const update = calls.sql.find((c) => /update episodes set/.test(c.text));
  assert.equal(update.values[0], "It was 30 degrees Celsius. It felt cool. Thanks for listening.");
  assert.match(update.text, /audio_url is null/);
  assert.deepEqual([calls.tts.length, calls.splice.length, calls.put.length], [0, 0, 0]);
});

test("a member who does not own the episode cannot edit or splice it", async () => {
  const { route, calls } = harness({
    caller: { userId: "member-1", role: "member", ownerApproved: false },
    canRun: false,
    episode: { ...EPISODE, user_id: "owner-1" },
  });
  const res = await route(jsonPost(edited("It felt warm.", "It felt 30 degrees Celsius.")), ctx);
  assert.equal(res.status, 404);
  assert.deepEqual([calls.tts.length, calls.splice.length, calls.put.length], [0, 0, 0]);
});

test("unknown episodes are refused", async () => {
  const missing = harness({ episode: null });
  assert.equal((await missing.route(jsonPost(edited("warm", "cool")), ctx)).status, 404);
  assert.equal(missing.calls.put.length, 0);
});

test("voice failure and ffmpeg failure leave the stored audio untouched", async () => {
  for (const [options, context] of [
    [{ failVoice: true }, "episode splice voice"],
    [{ failSplice: true }, "episode splice ffmpeg"],
  ]) {
    const { route, calls } = harness(options);
    const res = await route(jsonPost(edited("warm", "cool")), ctx);
    assert.equal(res.status, 502);
    assert.match((await res.json()).error, /voice|spliced/);
    assert.equal(calls.put.length, 0);
    assert.ok(!calls.sql.some((c) => /update episodes set/.test(c.text)));
    // The failure reaches sanitizeError (which reports to Sentry) — the
    // friendly 502 alone would leave it invisible on both sides.
    assert.deepEqual(
      calls.sanitize.map((c) => c.context),
      [context],
    );
  }
});

test("additional manual edits of a pending correction save only the text and invalidate approval", async () => {
  const { route, calls } = harness({ episode: { ...EPISODE, pending_correction: "rev1" } });
  const res = await route(jsonPost(edited("It felt warm.", "It felt cool.")), ctx);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).waitingForReview, true);
  assert.deepEqual([calls.tts.length, calls.splice.length, calls.put.length], [0, 0, 0]);
  assert.ok(calls.sql.some(c => c.text.includes("approved_correction = null")));
  assert.ok(calls.sql.some(c => c.text.includes("json_remove(fact_check")));
});
