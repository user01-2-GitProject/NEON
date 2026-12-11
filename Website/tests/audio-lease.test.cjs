const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const source = ts.transpileModule(readFileSync("lib/audio-lease.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function load(rows = []) {
  const calls = [];
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    return /select 1 as ok/.test(text) ? rows : [];
  };
  const exports = {};
  new Function("require", "exports", source)((name) => ({ "@/lib/db": { sql } })[name], exports);
  return { ...exports, calls };
}

test("renewing writes one lease row per run and tidies old ones", async () => {
  const { renewAudioLease, calls } = load();
  await renewAudioLease("run-1");
  assert.equal(calls.length, 2);
  assert.match(calls[0].text, /insert into app_settings/);
  assert.equal(calls[0].values[0], "audio_lease:run-1");
  assert.match(calls[1].text, /delete from app_settings where key like 'audio_lease:%'/);
});

test("a fresh lease is active and the look-up uses the lease window", async () => {
  const { audioLeaseActive, AUDIO_LEASE_SECONDS, calls } = load([{ ok: 1 }]);
  assert.equal(await audioLeaseActive("run-1"), true);
  assert.equal(calls[0].values[0], "audio_lease:run-1");
  assert.equal(calls[0].values[1], `-${AUDIO_LEASE_SECONDS} seconds`);
});

test("no row means no lease, so a page that is still open can take over", async () => {
  const { audioLeaseActive } = load([]);
  assert.equal(await audioLeaseActive("run-1"), false);
});

test("clearing deletes only that run's lease", async () => {
  const { clearAudioLease, calls } = load();
  await clearAudioLease("run-1");
  assert.match(calls[0].text, /delete from app_settings where key =/);
  assert.equal(calls[0].values[0], "audio_lease:run-1");
});
