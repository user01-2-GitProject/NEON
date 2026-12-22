const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const source = ts.transpileModule(readFileSync("lib/generate-episode-audio.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

test("audio runs one bounded TTS chunk per request, heartbeats, and publishes when complete", async () => {
  const calls = [];
  const chunks = [];
  const script = "Hello. ".repeat(500);
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, strings, values });
    if (/select e\.script/.test(text)) return [{ script, voice_id: "voice-1" }];
    if (/select chunk_index/.test(text)) return chunks;
    if (/insert into episode_audio_chunks/.test(text)) {
      chunks.push({ chunk_index: values[2], content_type: values[3], provider: values[4], data: values[5] });
    }
    if (/select data, content_type/.test(text)) return chunks;
    if (/update runs set status = 'done'/.test(text)) return [{ id: "run-1" }];
    if (/update episodes set audio_url/.test(text)) return [{ id: "episode-1" }];
    return [];
  };
  const stored = [];
  let ttsCalls = 0;
  const modules = {
    "@/lib/pronounce": { applyPronunciations: (s) => s },
    "@/lib/db": { sql },
    "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
    "@/lib/recording-length": require("./helpers/recording-length.cjs"),
    "@/lib/tts": { chunkText: (text, size) => Array.from({ length: Math.ceil(text.length / size) }, (_, i) => text.slice(i * size, (i + 1) * size)), synthesize: async (_text, voice) => { assert.equal(voice, "voice-1"); ttsCalls++; return { audio: Buffer.from(`mp3-${ttsCalls}`), contentType: "audio/mpeg", provider: "openai" }; } },
    "@/lib/storage": { getStorage: () => ({ put: async (...args) => stored.push(args), url: () => "/api/episodes/episode-1/audio", delete: async () => {} }) },
    "@/lib/mp3": { joinMp3: (parts) => Buffer.concat(parts) },
  };
  const exports = {};
  new Function("require", "exports", source)((name) => modules[name], exports);
  const first = await exports.generateEpisodeAudio("episode-1", "run-1");
  assert.equal(first.complete, false);
  assert.equal(stored.length, 0);
  const second = await exports.generateEpisodeAudio("episode-1", "run-1");
  assert.equal(second.complete, true);
  assert.equal(ttsCalls, 2);
  assert.ok(calls.some((call) => /heartbeat_at = strftime\('%Y-%m-%dT%H:%M:%fZ','now'\)/.test(call.text)));
  const finalize = calls.find((call) => /update episodes set audio_url/.test(call.text));
  assert.ok(finalize);
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { toQuery } = await import("../lib/db.ts");
  const db = createSqliteClient(":memory:");
  await db.all({ text: "insert into shows (id, title, fact_check_council) values ('show-1', '5W News', 1)", params: [] });
  await db.all({ text: "insert into episodes (id, show_id, title) values ('episode-1', 'show-1', 'News')", params: [] });
  await db.all({ text: "insert into runs (id, show_id, episode_id) values ('run-1', 'show-1', 'episode-1')", params: [] });
  const save = toQuery(finalize.strings, finalize.values);
  const episode = () => db.all({ text: "select status, audio_url from episodes", params: [] });
  await db.all(save);
  assert.deepEqual(await episode(), [{ status: "draft", audio_url: "/api/episodes/episode-1/audio" }]);

  await db.all({
    text: "update runs set fact_check = ?, error = ?",
    params: [JSON.stringify({ council: { verdict: "pass" } }), "Held as a draft: no current facts"],
  });
  await db.all(save);
  assert.equal((await episode())[0].status, "draft");
  // Every check writes "Held ...", and each one keeps the episode a draft.
  await db.all({ text: "update runs set error = ?", params: ["Held by reputation manager: the script didn't pass brand review."] });
  await db.all(save);
  assert.equal((await episode())[0].status, "draft");
  await db.all({ text: "update runs set error = null", params: [] });
  // News needs grade A: a council pass at B stays a draft here too.
  await db.all({ text: "update shows set genres = ?", params: ['["news"]'] });
  await db.all({ text: "update runs set fact_check = ?", params: [JSON.stringify({ council: { verdict: "pass" }, grade: { score: "B" } })] });
  await db.all(save);
  assert.equal((await episode())[0].status, "draft");
  await db.all({ text: "update runs set fact_check = ?", params: [JSON.stringify({ council: { verdict: "pass" }, grade: { score: "A" } })] });
  await db.all(save);
  assert.equal((await episode())[0].status, "published");

  // A rewrite that starts while audio is being made stops the older run.
  const load = calls.find((call) => /select e\.script/.test(call.text));
  await db.all({ text: "update runs set status = 'running'", params: [] });
  assert.equal((await db.all(toQuery(load.strings, load.values))).length, 1);
  await db.all({ text: "insert into runs (id, show_id, episode_id, started_at) values ('run-2', 'show-1', 'episode-1', '2999-01-01T00:00:00.000Z')", params: [] });
  assert.equal((await db.all(toQuery(load.strings, load.values))).length, 0);
  assert.equal(stored.length, 1);
});
