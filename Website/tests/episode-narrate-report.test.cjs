const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// "Make audio" / "Redo audio" runs on the server (lib/narrate-episode.ts),
// queued by the narrate route, so closing the page can't stop it.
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

const OWNER = { userId: "owner-1", role: "owner", ownerApproved: true };

function harness({ failVoice = false, pieces = 1, claimTaken = false, episode = EPISODE, caller = OWNER, canRun = true } = {}) {
  let recorded = 0;
  let live = episode && { ...episode };
  let lock = false;
  const calls = { renders: 0, dropped: [], put: [], sanitize: [], markers: [], queued: [] };
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    if (/from episodes e join shows s/.test(text)) return live ? [live] : [];
    if (/from show_pronunciations/.test(text)) return [];
    if (/update episodes set/.test(text)) { live.pending_correction = null; return [{ ...EPISODE, audio_url: "/api/episodes/ep-1/audio" }]; }
    if (/insert into app_settings/.test(text)) {
      if (String(values[0]).startsWith("correction_render:")) { if (lock) return []; lock = true; return [{ key: values[0] }]; }
      calls.markers.push("claim");
      return claimTaken ? [] : [{ key: values[0] }];
    }
    if (/update app_settings set updated_at/.test(text)) return [];
    if (/select key from app_settings/.test(text)) return calls.markers.at(-1) === "cleared" ? [] : [{ key: values[0] }];
    if (/update app_settings set value/.test(text)) {
      calls.markers.push(values[0]);
      return [];
    }
    if (/delete from app_settings/.test(text)) {
      if (String(values[0]).startsWith("correction_render:")) { lock = false; return []; }
      calls.markers.push("cleared");
      return [];
    }
    throw new Error(`unexpected query: ${text}`);
  };
  const lib = load("lib/narrate-episode.ts", {
    "@/lib/db": { sql },
    "@/lib/jobs": { enqueueJob: async (job) => void calls.queued.push(job) },
    "@/lib/voice-stand-in": require("./helpers/no-stand-in.cjs"),
    "@/lib/retry-wait": require("../lib/retry-wait.ts"),
    "@/lib/script-length": require("../lib/script-length.ts"),
    "@/lib/episode-pieces": {
      planPieces: async () => Array.from({ length: pieces }, (_, i) => ({ id: String(i), line: { text: "", voice: null } })),
      recordNextPiece: async () => {
        calls.renders++;
        if (failVoice) throw new Error("no key");
        return ++recorded >= pieces;
      },
      joinPieces: async (_job, key) => {
        calls.put.push(key);
        return { size: 12, seconds: 3, contentType: "audio/mpeg", provider: "edge" };
      },
    },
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
        deletePieces: async (id) => void calls.dropped.push(id),
        url: (key) => `/api/episodes/${key}/audio`,
      }),
    },
  });
  const route = load("app/api/episodes/[id]/narrate/route.ts", {
    "next/server": require("next/server"),
    "@/lib/auth": { runsShows: () => canRun },
    "@/lib/require-caller": { requireCaller: async () => caller },
    "@/lib/jobs": {
      enqueueJob: async (job) => {
        calls.queued.push(job);
      },
    },
    "@/lib/narrate-episode": lib,
  });
  const start = load("lib/start-audio.ts", {
    "@/lib/db": { sql: async () => live ? [live] : [] },
    "@/lib/clone-render": { startCloneRender: async () => assert.fail("no new episode generation") },
    "@/lib/narrate-episode": lib,
    "@/lib/jobs": { enqueueJob: async (job) => void calls.queued.push(job) },
  });
  return { lib, route, calls, start };
}

const ctx = { params: Promise.resolve({ id: "ep-1" }) };
const post = (body = {}) =>
  new Request("https://app.test/api/episodes/ep-1/narrate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

test("Make audio is queued on the server and answers straight away", async () => {
  const { route, calls } = harness();
  const res = await route.POST(post({ redo: true }), ctx);
  assert.equal(res.status, 202);
  assert.deepEqual(calls.queued, [{ kind: "narrate", episodeId: "ep-1", redo: true }]);
  assert.deepEqual(calls.put, []);
});

test("a member who does not own the episode cannot start narration", async () => {
  const { route, calls } = harness({
    caller: { userId: "member-1", role: "member", ownerApproved: false },
    canRun: false,
    episode: { ...EPISODE, user_id: "owner-1" },
  });
  const res = await route.POST(post({ redo: true }), ctx);
  assert.equal(res.status, 404);
  assert.deepEqual(calls.queued, []);
});

test("a second tap while the server is working doesn't queue it twice", async () => {
  const { route, calls } = harness({ claimTaken: true });
  const res = await route.POST(post({ redo: true }), ctx);
  assert.equal(res.status, 202);
  assert.equal((await res.json()).already, true);
  assert.deepEqual(calls.queued, []);
});

test("an episode that already has audio needs redo", async () => {
  const { route, calls } = harness({ episode: { ...EPISODE, audio_url: "/a" } });
  const res = await route.POST(post(), ctx);
  assert.equal(res.status, 409);
  assert.deepEqual(calls.queued, []);
});

test("a TTS failure reports to sanitizeError (Sentry) and keeps the friendly reason for the page", async () => {
  const { lib, calls } = harness({ failVoice: true });
  // The first two failures are tried again quietly.
  for (const tries of [0, 1]) {
    assert.equal((await lib.narrateEpisode("ep-1", false, { lane: 2, tries })).complete, false);
    assert.deepEqual(calls.queued.at(-1), { kind: "narrate", episodeId: "ep-1", redo: false, lane: 2, tries: tries + 1 });
  }
  assert.deepEqual(calls.markers, []);
  const result = await lib.narrateEpisode("ep-1", false, { lane: 2, tries: 2 });
  assert.equal(result.ok, false);
  assert.match(result.error, /voice: no key/);
  assert.equal(calls.put.length, 0);
  assert.deepEqual(
    calls.sanitize.map((c) => c.context),
    ["episode narrate"],
  );
  assert.equal(calls.sanitize[0].err.message, "no key");
  assert.deepEqual(calls.markers, ["failed: voice: no key"]);
});

test("a successful narration stores audio, clears the marker and reports nothing", async () => {
  const { lib, calls } = harness();
  const result = await lib.narrateEpisode("ep-1", true);
  assert.equal(result.ok, true);
  assert.deepEqual(calls.put, ["ep-1"]);
  assert.deepEqual(calls.sanitize, []);
  assert.deepEqual(calls.markers, ["cleared"]);
});

test("a long episode is narrated one piece per queue message", async () => {
  const { lib, calls } = harness({ pieces: 3 });
  assert.equal((await lib.narrateEpisode("ep-1", false, { lane: 1 })).complete, false);
  assert.equal((await lib.narrateEpisode("ep-1", false, { lane: 1 })).complete, false);
  assert.deepEqual(calls.put, []);
  assert.deepEqual(calls.markers, [], "the page is still told it's working");
  assert.equal((await lib.narrateEpisode("ep-1", false, { lane: 1 })).complete, true);
  assert.equal(calls.queued.length, 2);
  assert.deepEqual(calls.put, ["ep-1"]);
  assert.deepEqual(calls.dropped, ["narrate-ep-1"]);
});

test("held or stale correction jobs never call the renderer or overwrite live audio", async () => {
  const { createHash } = require("node:crypto");
  const hash = createHash("sha256").update(EPISODE.script).digest("hex");
  const pending = { ...EPISODE, audio_url: "/old", pending_correction: "rev1", approved_correction: hash, correction_grade_a: true };
  for (const episode of [
    { ...pending, correction_grade_a: false },
    { ...pending, approved_correction: null },
    { ...pending, script: "A later edit" },
  ]) {
    const { lib, route, calls } = harness({ episode });
    assert.equal((await route.POST(post({ redo: true }), ctx)).status, 409);
    assert.equal((await lib.narrateEpisode("ep-1", true, { correction: "rev1" })).ok, false);
    assert.equal(calls.renders, 0);
    assert.deepEqual(calls.put, []);
    assert.deepEqual(calls.queued, []);
  }
  const { lib, calls } = harness({ episode: pending });
  await lib.narrateEpisode("ep-1", true, { correction: "older" });
  await lib.narrateEpisode("ep-1", true);
  assert.equal(calls.renders, 0);
  assert.deepEqual(calls.put, []);
});

test("an approved correction swaps the audio once, even when the completed message is replayed", async () => {
  const { createHash } = require("node:crypto");
  const { lib, route, calls } = harness({ episode: {
    ...EPISODE, audio_url: "/old", pending_correction: "rev1",
    approved_correction: createHash("sha256").update(EPISODE.script).digest("hex"), correction_grade_a: true,
  } });
  assert.equal((await route.POST(post({ redo: true }), ctx)).status, 202);
  assert.deepEqual(calls.queued, [{ kind: "narrate", episodeId: "ep-1", redo: true, correction: "rev1" }]);
  assert.deepEqual(calls.put, []);
  await Promise.all([lib.narrateEpisode("ep-1", true, { correction: "rev1" }), lib.narrateEpisode("ep-1", true, { correction: "rev1" })]);
  await lib.narrateEpisode("ep-1", true, { correction: "rev1" });
  assert.equal(calls.renders, 1);
  assert.deepEqual(calls.put, ["ep-1"]);
});

test("after a fresh A the check route's startAudio queues replacement, not a new episode", async () => {
  const { createHash } = require("node:crypto");
  const pending = { ...EPISODE, audio_url: "/old", pending_correction: "rev1", correction_grade_a: true,
    approved_correction: createHash("sha256").update(EPISODE.script).digest("hex") };
  const held = harness({ episode: { ...pending, correction_grade_a: false } });
  assert.equal(await held.start.startAudio("ep-1", "r1"), false);
  assert.deepEqual(held.calls.queued, []);
  const approved = harness({ episode: pending });
  assert.equal(await approved.start.startAudio("ep-1", "r1"), true);
  assert.deepEqual(approved.calls.queued, [{ kind: "narrate", episodeId: "ep-1", redo: true, correction: "rev1" }]);
  assert.deepEqual(approved.calls.put, []);
});

test("a second copy of a finished Redo's message records nothing again", async () => {
  const { lib, calls } = harness();
  assert.equal((await lib.narrateEpisode("ep-1", true)).complete, true);
  assert.equal((await lib.narrateEpisode("ep-1", true)).complete, true);
  assert.equal(calls.renders, 1);
});
