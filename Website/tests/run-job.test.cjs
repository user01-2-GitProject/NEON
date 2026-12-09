const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const source = ts.transpileModule(readFileSync("lib/run-job.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function load({ runRows = [], finishAudio = async () => "done" } = {}) {
  const log = { generated: [], leases: [], enqueued: [], captured: [], finished: [] };
  const modules = {
    "@/lib/db": { sql: async () => runRows },
    "@/lib/generate": { generateEpisode: async (...args) => void log.generated.push(args) },
    "@/lib/audio-lease": { renewAudioLease: async (id) => void log.leases.push(id) },
    "@/lib/finish-episode-audio": {
      finishEpisodeAudio: async (id) => {
        log.finished.push(id);
        return finishAudio(id);
      },
    },
    "@/lib/jobs": { enqueueJob: async (job, fallback) => void log.enqueued.push({ job, fallback }) },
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

test("a finished script with finishAudio queues the audio job and takes the lease first", async () => {
  const { runJob, log } = load({ runRows: [{ episode_id: "ep-1" }] });
  await runJob(generateJob({ finishAudio: true }));
  assert.equal(log.generated.length, 1);
  assert.deepEqual(log.leases, ["run-1"]);
  assert.equal(log.enqueued.length, 1);
  assert.deepEqual(log.enqueued[0].job, { kind: "audio", runId: "run-1" });
});

test("without a queue the fallback runs the audio job", async () => {
  const { runJob, log } = load({ runRows: [{ episode_id: "ep-1" }] });
  await runJob(generateJob({ finishAudio: true }));
  await log.enqueued[0].fallback();
  assert.deepEqual(log.finished, ["run-1"]);
});

test("a generate job without finishAudio does not queue audio", async () => {
  const { runJob, log } = load({ runRows: [{ episode_id: "ep-1" }] });
  await runJob(generateJob());
  assert.equal(log.enqueued.length, 0);
  assert.equal(log.leases.length, 0);
});

test("no audio job when the script step did not leave a finished draft", async () => {
  const { runJob, log } = load({ runRows: [] });
  await runJob(generateJob({ finishAudio: true }));
  assert.equal(log.enqueued.length, 0);
  assert.equal(log.leases.length, 0);
});

test("an audio job runs the audio and never throws, so the queue does not replay paid work", async () => {
  const { runJob, log } = load({
    finishAudio: async () => {
      throw new Error("tts exploded");
    },
  });
  await runJob({ kind: "audio", runId: "run-9" });
  assert.deepEqual(log.finished, ["run-9"]);
  assert.equal(log.captured.length, 1);
  assert.equal(log.captured[0][1], "background audio");
});
