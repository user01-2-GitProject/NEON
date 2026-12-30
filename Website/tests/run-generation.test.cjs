const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Loads lib/run-generation.ts with a stubbed db and a recording Sentry
// capture, mirroring the module's two imports.
function loadRunGeneration() {
  const source = ts.transpileModule(readFileSync("lib/run-generation.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const queries = [];
  const captures = [];
  const exports = {};
  new Function("require", "exports", source)((name) => {
    if (name === "@/lib/db") return { sql: async (strings, ...values) => { queries.push({ text: strings.join("?"), values }); } };
    if (name === "@/sentry.server.config") return { captureServerException: (err, context) => { captures.push({ err, context }); } };
    const off = require("./helpers/memberships-off.cjs");
    if (name in off) return off[name];
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return { run: exports.runGenerationInBackground, queries, captures };
}

test("a background generation throw marks its run failed with the reason", async () => {
  const { run, queries, captures } = loadRunGeneration();
  const original = console.error;
  console.error = () => {};
  try {
    await run("run-1", async () => { throw new Error("request timed out"); });
  } finally {
    console.error = original;
  }
  assert.match(queries[0].text, /status = 'failed'/);
  assert.match(queries[0].text, /finished_at = strftime\('%Y-%m-%dT%H:%M:%fZ','now'\)/);
  assert.equal(queries[0].values[0], "request timed out");
  assert.equal(queries[0].values[1], "run-1");
  // The route already answered 202, so this capture is the only Sentry
  // signal a background generation failure leaves.
  assert.equal(captures.length, 1);
  assert.equal(captures[0].err.message, "request timed out");
  assert.equal(captures[0].context, "background generation");
});

test("a successful background generation captures nothing", async () => {
  const { run, queries, captures } = loadRunGeneration();
  await run("run-2", async () => "ok");
  assert.equal(queries.length, 0);
  assert.equal(captures.length, 0);
});
