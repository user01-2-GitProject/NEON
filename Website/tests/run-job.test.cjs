const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const source = ts.transpileModule(readFileSync("lib/run-job.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function load({ runRows = [], written = [], start = async () => true } = {}) {
  const log = { generated: [], captured: [], started: [] };
  const modules = {
    ...require("./helpers/memberships-off.cjs"),
    "@/lib/db": { sql: async (text) => (/select 1 as yes/.test(text.join("?")) ? written : runRows) },
    "@/lib/generate": { generateEpisode: async (...args) => void log.generated.push(args) },
    "@/lib/clone-render": {
      startCloneRender: async (episodeId, runId, _db, lane) => {
        log.started.push([episodeId, runId, lane]);
        return start();
      },
    },
    "@/lib/narrate-episode": { narrateEpisode: async (...args) => void (log.narrated = args) },
    "@/lib/run-generation": {
      runGenerationInBackground: async (_runId, generate) => {
        await generate();
      },
    },
    "@/sentry.server.config": { captureServerException: (err, where) => log.captured.push([String(err), where]) },
  };
  const exports = {};
  new Function("require", "exports", source)((name) => modules[name], exports);
  return { runJob: exports.runJob, log };
}

const generateJob = (extra = {}) => ({
  kind: "generate",
  runId: "run-1",
  args: ["show-1", "external", undefined, undefined, "run-1"],
  ...extra,
});

test("a finished script with finishAudio is recorded next, in the same lane", async () => {
  const { runJob, log } = load({ runRows: [{ episode_id: "ep-1" }] });
  await runJob(generateJob({ finishAudio: true, lane: 2 }));
  assert.equal(log.generated.length, 1);
  assert.deepEqual(log.started, [["ep-1", "run-1", 2]]);
});

test("a generate message that comes twice doesn't write a second script", async () => {
  const { runJob, log } = load({ runRows: [{ episode_id: "ep-1" }], written: [{ yes: 1 }] });
  await runJob(generateJob({ finishAudio: true }));
  assert.equal(log.generated.length, 0);
  assert.equal(log.started.length, 1);
});

test("a generate job without finishAudio starts no recording", async () => {
  const { runJob, log } = load({ runRows: [{ episode_id: "ep-1" }] });
  await runJob(generateJob());
  assert.deepEqual(log.started, []);
});

test("no recording when the script step did not leave a finished draft", async () => {
  const { runJob, log } = load({ runRows: [] });
  await runJob(generateJob({ finishAudio: true }));
  assert.deepEqual(log.started, []);
});

test("an audio job queued before pieces existed still finds its episode, and never throws", async () => {
  const { runJob, log } = load({
    runRows: [{ episode_id: "ep-9" }],
    start: async () => {
      throw new Error("tts exploded");
    },
  });
  await runJob({ kind: "audio", runId: "run-9" });
  assert.deepEqual(log.started, [["ep-9", "run-9", undefined]]);
  assert.equal(log.captured.length, 1);
  assert.equal(log.captured[0][1], "background audio");
});

test("a narrate job hands on its lane and how often the piece has failed", async () => {
  const { runJob, log } = load();
  await runJob({ kind: "narrate", episodeId: "ep-1", redo: true, lane: 2, tries: 1 });
  assert.deepEqual(log.narrated, ["ep-1", true, { lane: 2, tries: 1 }]);
});
