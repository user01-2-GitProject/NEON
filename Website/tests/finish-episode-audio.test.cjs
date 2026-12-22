const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const source = ts.transpileModule(readFileSync("lib/finish-episode-audio.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function load({ run }) {
  const log = { claims: 0, failedUpdates: 0, renewed: 0, cleared: 0 };
  const sql = async (strings) => {
    const text = strings.join("?");
    if (/from runs r join episodes e/.test(text)) return run ? [run] : [];
    if (/update runs set status = 'running'/.test(text)) log.claims += 1;
    if (/update runs set status = 'failed'/.test(text)) log.failedUpdates += 1;
    return [];
  };
  const modules = {
    "@/lib/db": { sql },
    "@/lib/script-review": { scriptReview: async () => "passed" },
    "@/lib/generate-episode-audio": { generateEpisodeAudio: async () => ({ complete: true }) },
    "@/lib/audio-lease": {
      renewAudioLease: async () => void (log.renewed += 1),
      clearAudioLease: async () => void (log.cleared += 1),
    },
  };
  const exports = {};
  new Function("require", "exports", source)((name) => modules[name], exports);
  return { finish: exports.finishEpisodeAudio, log };
}

const draft = { episode_id: "ep-1", run_status: "done", episode_status: "draft" };

test("keeps going until the audio is complete, holding the lease and clearing it at the end", async () => {
  const { finish, log } = load({ run: draft });
  let calls = 0;
  const result = await finish("run-1", { generate: async () => ({ complete: ++calls >= 3 }) });
  assert.equal(result, "done");
  assert.equal(calls, 3);
  assert.equal(log.renewed, 3);
  assert.equal(log.cleared, 1);
  assert.equal(log.claims, 1);
});

test("does nothing when the episode is already published", async () => {
  const { finish, log } = load({ run: { episode_id: "ep-1", run_status: "done", episode_status: "published" } });
  let calls = 0;
  const result = await finish("run-1", { generate: async () => (calls++, { complete: true }) });
  assert.equal(result, "done");
  assert.equal(calls, 0);
  assert.equal(log.claims, 0);
});

test("skips a run that does not exist", async () => {
  const { finish } = load({ run: null });
  assert.equal(await finish("missing", { generate: async () => assert.fail("should not run") }), "skipped");
});

test("a single failed chunk is retried from the saved chunks and the episode still finishes", async () => {
  const { finish, log } = load({ run: draft });
  let calls = 0;
  const result = await finish("run-1", {
    generate: async () => {
      calls += 1;
      if (calls === 2) throw new Error("voice hiccup");
      return { complete: calls >= 3 };
    },
  });
  assert.equal(result, "done");
  assert.equal(calls, 3);
  // The run is put back to "running" after the failure so the next try can continue.
  assert.equal(log.claims, 2);
});

test("gives up after three failures in a row and still clears the lease", async () => {
  const { finish, log } = load({ run: draft });
  let calls = 0;
  const result = await finish("run-1", {
    generate: async () => {
      calls += 1;
      throw new Error("provider down");
    },
  });
  assert.equal(result, "failed");
  assert.equal(calls, 3);
  assert.equal(log.cleared, 1);
});

test("a success between failures resets the count", async () => {
  const { finish } = load({ run: draft });
  const script = [new Error("a"), new Error("b"), { complete: false }, new Error("c"), new Error("d"), { complete: true }];
  let i = 0;
  const result = await finish("run-1", {
    generate: async () => {
      const next = script[i++];
      if (next instanceof Error) throw next;
      return next;
    },
  });
  assert.equal(result, "done");
  assert.equal(i, 6);
});

test("a script a check is holding is never read aloud; an old voice failure is cleared", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { toQuery } = await import("../lib/db.ts");
  const db = createSqliteClient(":memory:");
  const sql = (strings, ...values) => db.all(toQuery(strings, values));
  await sql`insert into shows (id, title) values ('s1', 'Show')`;
  await sql`insert into episodes (id, show_id, title) values ('ep-1', 's1', 'One')`;
  const review = await import("../lib/script-review.ts");
  const modules = {
    "@/lib/db": { sql },
    "@/lib/generate-episode-audio": {},
    "@/lib/script-review": { scriptReview: (id) => review.scriptReview(id, sql) },
    "@/lib/audio-lease": { renewAudioLease: async () => {}, clearAudioLease: async () => {} },
  };
  const exports = {};
  new Function("require", "exports", source)((name) => modules[name], exports);
  const seen = {};
  for (const note of ["Held by reputation manager: no", "Held as a draft: no facts", "voice hiccup"]) {
    await sql`delete from runs`;
    await sql`insert into runs (id, show_id, episode_id, status, error) values ('r1', 's1', 'ep-1', 'done', ${note})`;
    await exports.finishEpisodeAudio("r1", {
      generate: async () => {
        [seen[note]] = await sql`select status, error from runs where id = 'r1'`;
        return { complete: true };
      },
    });
  }
  assert.deepEqual(seen, { "voice hiccup": { status: "running", error: null } });
});
