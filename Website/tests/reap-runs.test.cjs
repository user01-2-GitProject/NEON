const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Loads lib/reap-runs.ts with a stubbed db (returning the given reaped rows)
// and a recording Sentry capture, mirroring the module's two imports.
function loadReaper(rows = []) {
  const source = ts.transpileModule(readFileSync("lib/reap-runs.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const queries = [];
  const captures = [];
  const exports = {};
  new Function("require", "exports", source)((name) => {
    if (name === "@/lib/db") {
      return {
        sql: async (strings, ...values) => {
          queries.push({ text: strings.join("?"), values });
          return rows;
        },
      };
    }
    if (name === "@/sentry.server.config") {
      return { captureServerException: (err, context) => { captures.push({ err, context }); } };
    }
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return { reap: exports.reapStuckRuns, queries, captures };
}

test("reaper fails only runs that are still running and older than ten minutes", async () => {
  const { reap, queries, captures } = loadReaper();
  await reap();
  const query = queries[0];
  assert.match(query.text, /status = 'failed'/);
  assert.match(query.text, /where status = 'running'/);
  assert.match(query.text, /scheduled_for is null/);
  // A recording waits its turn between pieces, so it gets longer.
  assert.match(query.text, /coalesce\(heartbeat_at, started_at\) < strftime\('%Y-%m-%dT%H:%M:%fZ','now',[^)]*case when tts_provider = 'queued' then '-30 minutes' else '-10 minutes' end\)/);
  assert.match(query.text, /finished_at = strftime\('%Y-%m-%dT%H:%M:%fZ','now'\)/);
  assert.match(query.text, /returning id/);
  assert.equal(captures.length, 0);
});

test("each reaped run is reported to Sentry once, with a fixed context", async () => {
  const { reap, captures } = loadReaper([{ id: "run-1" }, { id: "run-2" }]);
  const original = console.error;
  console.error = () => {};
  try {
    await reap();
  } finally {
    console.error = original;
  }
  // A worker that died mid-run throws nothing, so this capture is the only
  // Sentry signal a reaped run leaves. Fixed message and context: Sentry
  // groups the reaps into one issue and counts them, and the `where
  // status = 'running'` clause is the exactly-once guard — a run already
  // failed by the funnel is never reaped, so never reported twice.
  assert.equal(captures.length, 2);
  for (const capture of captures) {
    assert.equal(capture.err.message, "Generation timed out");
    assert.equal(capture.context, "stuck run reaped");
  }
});
