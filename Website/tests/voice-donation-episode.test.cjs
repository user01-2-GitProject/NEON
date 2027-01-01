// A donated voice that is taken back while its episode is being finished, and
// one whose episode was made ahead: neither comes out in that voice.
const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

const sent = [];
const env = { JOBS: { send: async (job) => void sent.push(job) } };
mock.module("@opennextjs/cloudflare", { namedExports: { getCloudflareContext: async () => ({ env }) } });
mock.module("../sentry.server.config.ts", { namedExports: { captureServerException: () => {} } });
mock.module("../lib/voice-donation-script.ts", { namedExports: { voicesMayRead: async () => true } });
mock.module("../lib/neon-plug.ts", { namedExports: { loadPlugs: async () => ({ open: null, close: null }), plugTag: () => null, withPlugAudio: (x) => x } });
const frame = new Uint8Array(417 * 40);
for (let i = 0; i < 40; i++) frame.set([0xff, 0xfb, 0x90, 0xc0], i * 417);
const read = [];
const tts = { ...require("../lib/tts.ts") };
mock.module("../lib/tts.ts", { namedExports: { ...tts, synthesize: async (_text, voice) => { read.push(voice); return { audio: frame, contentType: "audio/mpeg", provider: "edge" }; } } });

const pieces = new Map();
const of = (job) => pieces.get(job) ?? pieces.set(job, new Map()).get(job);
let joining = async () => {};
const store = {
  putPiece: async (j, n, b) => void of(j).set(n, b), getPiece: async (j, n) => of(j).get(n) ?? null, listPieces: async (j) => [...of(j)].map(([name, b]) => ({ name, size: b.length })),
  deletePiece: async (j, n) => void of(j).delete(n), deletePieces: async (j) => void pieces.delete(j), delete: async () => {},
  putChunks: async (_key, chunks) => { for await (const _ of chunks); await joining(); }, url: (id) => `/api/episodes/${id}/audio`,
};
mock.module("../lib/storage.ts", { namedExports: { getStorage: () => store } });

const { fresh, addShow } = require("./helpers/members.cjs");
const { planPieces } = require("../lib/episode-pieces.ts");
const { donatedVoice, parseVoicesUsed } = require("../lib/voices.ts");
const { claimNarrate, narrateEpisode } = require("../lib/narrate-episode.ts");
const { generateEpisodeAudio } = require("../lib/generate-episode-audio.ts");
const { readAgain } = require("../lib/voice-donation-again.ts");
const m = require("../lib/machine-jobs.ts");
const v = require("../lib/voice-donation.ts");

const id = "a".repeat(32);
const voice = donatedVoice(id);
let sql;
async function ready() {
  process.env.VOICE_DONATIONS = "on";
  sql = await fresh({ live: false, machineShows: ["all"] });
  pieces.clear();
  sent.length = read.length = 0;
  joining = async () => {};
  await sql`insert into voice_donations (id, user_id, status, credit, stand_in) values (${id}, 'ann', 'in_use', 'Marge', 'woman')`;
  const { key } = await m.addMachine(sql, "bat", 0);
  await m.takeNext(sql, await m.machineFor(sql, `Bearer ${key}`), [], true);
  const show = await addShow("bo", { voice });
  await sql`insert into episodes (id, show_id, title, script, status) values ('e1', ${show}, 'One', 'Hello there.', 'draft')`;
  return show;
}
const back = () => v.takeBack(sql, store, id, { status: "taken_back", why: "x" });
const allIn = async (job) => { for (const p of await planPieces("Hello there.", voice, null)) await store.putPiece(job, `${p.id}_1000_pocket`, frame); };
const now = async () => (await sql`select status, audio_url, voices from episodes where id = 'e1'`)[0];

test("read aloud again by a stand-in when it is taken back while the pieces are joined", async () => {
  await ready();
  await claimNarrate("e1");
  await allIn("narrate-e1");
  joining = back;
  assert.deepEqual(await narrateEpisode("e1", false), { ok: true, complete: false });
  assert.deepEqual([(await now()).status, (await now()).audio_url], ["draft", null]);
  joining = async () => {};
  assert.equal(sent.length, 1);
  await narrateEpisode("e1", sent[0].redo, sent[0]);
  const done = await now();
  assert.equal(done.status, "published");
  assert.ok(read.length && read.every((r) => /^edge:en-US-(Ava|Emma|Jenny|Aria|Michelle)/.test(r)), String(read));
  assert.equal(parseVoicesUsed(done.voices).donated, undefined);
});

test("the same for an episode a show makes by itself, and with the voice still there it is credited", async () => {
  for (const taken of [true, false]) {
    const show = await ready();
    await sql`insert into runs (id, show_id, episode_id, status) values ('r1', ${show}, 'e1', 'running')`;
    await allIn("r1");
    if (taken) joining = back;
    const step = await generateEpisodeAudio("e1", "r1");
    if (!taken) {
      assert.equal(step.complete, true);
      assert.deepEqual(parseVoicesUsed((await now()).voices).donated, [id]);
      assert.deepEqual(await v.creditsFor(sql, (await now()).voices), [{ id, credit: "Marge" }]);
      continue;
    }
    assert.deepEqual(step, { complete: false });
    assert.equal((await now()).audio_url, null);
    joining = async () => {};
    let next;
    do next = await generateEpisodeAudio("e1", "r1"); while (!next.complete);
    assert.equal(parseVoicesUsed((await now()).voices).donated, undefined);
  }
});

test("made ahead: read again in time for its slot", async () => {
  await ready();
  const soon = new Date(Date.now() + 3600e3).toISOString();
  await sql`update episodes set status = 'scheduled', audio_url = '/a', scheduled_for = ${soon}, voices = ${JSON.stringify({ by: ["pocket"], donated: [id] })}`;
  await back();
  await readAgain();
  await readAgain();
  assert.deepEqual(sent.map((j) => [j.kind, j.episodeId, j.redo]), [["narrate", "e1", false]], "once");
  await sql`update app_settings set value = 'failed: x' where key = 'narrate_job:e1'`;
  await readAgain();
  assert.equal(sent.length, 1, "one that just failed gets a rest");
  await sql`update app_settings set updated_at = '2026-01-01T00:00:00.000Z' where key = 'narrate_job:e1'`;
  await readAgain();
  assert.equal(sent.length, 2);
  await narrateEpisode("e1", false);
  const done = await now();
  assert.deepEqual([done.status, done.audio_url], ["scheduled", "/api/episodes/e1/audio"]);
  assert.ok(!done.voices.includes(id) && !done.voices.includes("again"));
});
