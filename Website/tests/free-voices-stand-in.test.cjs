// Kokoro's voices next to Microsoft's: the daily limit, and one service standing
// in for the other. No request leaves this test.
const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

process.env.OPENROUTER_API_KEY = "neon-key";
const edge = { up: true, voices: [] };
const pieces = new Map();
mock.module("../lib/audio-tools.ts", { namedExports: { audioTools: async () => ({ fetch: async (url, init) => {
  if (url.endsWith("/join")) return new Response(new Uint8Array([255, 251, 144, 0]));
  edge.voices.push(JSON.parse(init.body).voice);
  return edge.up ? new Response("mp3") : new Response("down", { status: 502 });
} }) } });
mock.module("../lib/neon-plug.ts", { namedExports: { loadPlugs: async () => ({}), plugTag: () => null } });
mock.module("../lib/storage.ts", { namedExports: { getStorage: () => ({
  url: (id) => `/api/episodes/${id}/audio`,
  listPieces: async (job) => [...(pieces.get(job) ?? new Map())].map(([name, bytes]) => ({ name, size: bytes.length })),
  putPiece: async (job, name, bytes) => { if (!pieces.has(job)) pieces.set(job, new Map()); pieces.get(job).set(name, bytes); },
  getPiece: async (job, name) => pieces.get(job)?.get(name) ?? null,
  putChunks: async (_id, chunks) => { for await (const _ of chunks); },
  deletePieces: async (job) => void pieces.delete(job),
}) } });

const { fresh, addShow } = require("./helpers/members.cjs");
const { saveMembershipConfig, getMembershipConfig } = require("../lib/membership.ts");
const k = require("../lib/kokoro.ts");
const v = require("../lib/voices.ts");
const { castVoices, standInAfter, recast } = require("../lib/voice-stand-in.ts");
const { generateEpisodeAudio } = require("../lib/generate-episode-audio.ts");
const { synthesize } = require("../lib/tts.ts");

const kokoro = { status: 200, type: "audio/mpeg", asked: [] };
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), k.KOKORO_URL, "nothing else is asked");
  kokoro.asked.push({ ...JSON.parse(init.body), key: init.headers.Authorization });
  return new Response(kokoro.status === 200 ? "mp3" : "no", { status: kokoro.status, headers: { "content-type": kokoro.type } });
};
// The waits between tries aren't what is tested here.
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...args) => realTimeout(fn, ms >= 3000 && ms <= 9000 ? 0 : ms, ...args);

async function start(settings = { kokoroOpen: true }) {
  const sql = await fresh();
  const saved = await saveMembershipConfig(settings);
  assert.ok(!saved.error, saved.error);
  Object.assign(edge, { up: true, voices: [] });
  Object.assign(kokoro, { status: 200, type: "audio/mpeg", asked: [] });
  pieces.clear();
  return sql;
}
const count = async (sql) => (await sql`select key, value from app_settings where key glob 'kokoro_letters:*'`).map((r) => Number(r.value));
const HOSTS = [{ name: "Rosa", voice: "kokoro:bf_emma" }, { name: "Theo", voice: "edge:en-US-BrianNeural" }];
const SCRIPT = "Rosa: The boat is winning.\nTheo: Again?\nRosa: Again.";
let runs = 0;
async function episode(sql, hosts = HOSTS, voice = null) {
  const n = ++runs;
  const show = await addShow("ann", { hosts, voice });
  await sql`insert into episodes (id, show_id, title, script, status) values (${`e${n}`}, ${show}, 'One', ${SCRIPT}, 'draft')`;
  await sql`insert into runs (id, show_id, episode_id, status) values (${`run${n}`}, ${show}, ${`e${n}`}, 'running')`;
  const make = async () => { for (let i = 0; i < 9; i++) if ((await generateEpisodeAudio(`e${n}`, `run${n}`)).complete) return true; return false; };
  const voices = async () => JSON.parse((await sql`select voices from episodes where id = ${`e${n}`}`)[0].voices);
  return { make, voices };
}

test("switched off by default: not offered, never asked, and a show that has one is read by Microsoft", async () => {
  const sql = await start({});
  assert.equal((await getMembershipConfig()).kokoroOpen, false);
  assert.equal(await k.kokoroOpen(), false);
  await assert.rejects(synthesize("Hello", "kokoro:bf_emma"), k.KokoroClosedError);
  const e = await episode(sql);
  assert.equal(await e.make(), true);
  assert.equal(kokoro.asked.length, 0);
  assert.deepEqual(await e.voices(), { by: ["edge"], instead_of: "kokoro" });
});

test("both read their own hosts; the letters are counted once and the makers are kept", async () => {
  const sql = await start();
  const e = await episode(sql);
  assert.equal(await e.make(), true);
  assert.deepEqual(kokoro.asked.map((a) => [a.model, a.voice, a.response_format, a.key]), Array(2).fill(["hexgrad/kokoro-82m", "bf_emma", "mp3", "Bearer neon-key"]));
  assert.deepEqual(edge.voices, ["en-US-BrianNeural"]);
  assert.deepEqual(await count(sql), ["The boat is winning.", "Again."].map((t) => t.length).reduce((a, b) => [a[0] + b], [0]));
  const used = await e.voices();
  assert.deepEqual([used.by.sort(), used.instead_of], [["edge", "kokoro"], null]);
  assert.deepEqual(await sql`select 1 from app_settings where key glob 'episode_voices:*'`, []);
});

test("an episode that doesn't fit in today's limit is read by Microsoft from the start", async () => {
  const sql = await start({ kokoroOpen: true, kokoroLettersPerDay: 40 });
  const first = await episode(sql);
  const second = await episode(sql);
  await first.make();
  await second.make();
  assert.deepEqual(await count(sql), [26]);
  assert.equal((await second.voices()).instead_of, "kokoro");
  await assert.rejects(k.kokoroSpeech("a".repeat(15), "bf_emma"), /today's limit/);
  await sql`update app_settings set key = 'kokoro_letters:2020-01-01' where key glob 'kokoro_letters:*'`;
  await k.kokoroSpeech("a".repeat(15), "bf_emma");
  assert.deepEqual(await count(sql), [15], "a new day starts at zero");
});

test("episodes started at the same moment can't pass the limit together", async () => {
  const sql = await start({ kokoroOpen: true, kokoroLettersPerDay: 100 });
  const got = await Promise.all(Array.from({ length: 8 }, () => k.takeKokoroLetters(sql, 30)));
  assert.equal(got.filter(Boolean).length, 3);
});

test("when Kokoro keeps failing, Microsoft reads the whole episode, not half", async () => {
  const sql = await start();
  const e = await episode(sql);
  kokoro.status = 503;
  await assert.rejects(e.make(), /Free voice failed \(Kokoro\)/);
  await assert.rejects(e.make(), /Free voice failed/);
  assert.equal(await e.make(), true, "the third failure hands over");
  assert.deepEqual(await e.voices(), { by: ["edge"], instead_of: "kokoro" });
});

test("when Microsoft keeps failing, Kokoro reads it, counted; closed, it just goes on trying", async () => {
  const sql = await start();
  edge.up = false;
  const e = await episode(sql, [], null);
  for (let i = 0; i < 2; i++) await assert.rejects(e.make(), /Microsoft Edge/);
  assert.equal(await e.make(), true);
  assert.deepEqual(await e.voices(), { by: ["kokoro"], instead_of: "edge" });
  assert.deepEqual(await count(sql), [SCRIPT.length]);

  await saveMembershipConfig({ kokoroOpen: false });
  const shut = await episode(sql, [], null);
  for (let i = 0; i < 4; i++) await assert.rejects(shut.make(), /Microsoft Edge/);
});

test("a paid voice or a missing script part is nobody's to stand in for", async () => {
  const sql = await start();
  const cast = { voiceId: "fish:abc", hosts: null };
  for (let i = 0; i < 4; i++) assert.equal(await standInAfter("j", new Error("Fish Audio TTS failed (500)"), cast, SCRIPT, sql), false);
  assert.deepEqual(await castVoices("j", cast, SCRIPT, sql), { ...cast, out: null });
});

test("stand-ins keep the kind of voice, one each, and never use Sterling's", () => {
  const cast = { voiceId: "kokoro:bm_george", hosts: [{ name: "A", voice: "kokoro:bm_lewis" }, { name: "B", voice: "kokoro:bf_emma" }, { name: "C", voice: "fish:x" }] };
  const now = recast(cast, "kokoro");
  const ids = [now.voiceId, ...now.hosts.map((h) => h.voice)];
  assert.equal(new Set(ids).size, 4);
  assert.equal(ids[3], "fish:x");
  const kind = (id) => { const c = v.VOICE_CATALOG.find((x) => x.id === id); return c && `${c.accent} ${c.gender}`; };
  assert.deepEqual([kind(ids[0]), kind(ids[2])], ["British man", "British woman"]);
  for (const from of ["edge", "kokoro"]) {
    const all = v.VOICE_CATALOG.filter((x) => x.source === from).map((x) => x.id);
    const swap = v.standInVoices(all, from);
    assert.equal(swap.size, all.length);
    for (const [a, b] of swap) {
      assert.notEqual(b, "edge:en-GB-RyanNeural");
      assert.equal(kind(a).split(" ").at(-1), kind(b).split(" ").at(-1), `${a} -> ${b}`);
    }
  }
});

test("words instead of audio, or a live line, never go out as silence", async () => {
  await start();
  kokoro.type = "application/json";
  await assert.rejects(k.kokoroSpeech("Hi", "bf_emma"), /no audio came back/);
  const live = await synthesize("Hi", "kokoro:bf_emma", null, { standIn: true });
  assert.equal(live.provider, "edge");
});

test("the maker stands next to every voice, and in an episode's small print", () => {
  assert.equal(v.creditedLabel({ id: "kokoro:bf_emma", label: "British female 3" }), "British female 3 | warm · Voice by Kokoro");
  for (const voice of v.VOICE_CATALOG) assert.match(v.voiceBy(voice.id), /^Voice by \w/);
  assert.equal(v.voiceBy("something-else"), "");
  assert.equal(v.voicesCredit(v.parseVoicesUsed('{"by":["edge","kokoro"],"instead_of":null}')), "Voices by Microsoft and Kokoro.");
  assert.equal(v.voicesCredit({ by: ["edge"], instead_of: "kokoro" }), "Voice by Microsoft. Kokoro couldn't read this one, so a similar voice did.");
  assert.equal(v.voicesCredit({ by: ["queued"] }), null);
  assert.equal(v.parseVoicesUsed("not json"), null);
  const { readLines } = require("../lib/show-lines.ts");
  const spec = { title: "T", description: "D", hosts: [{ name: "Rosa", voice: "edge:en-US-AvaNeural" }], genres: [], body: "## About the show\nBoats", cadence: "manual", target_minutes: 10 };
  const choices = (kokoroToo, machinesToo) => readLines(spec, kokoroToo, machinesToo).flatMap((g) => g.lines).find((l) => l.key === "host.0.voice").choices;
  assert.ok(choices(false).every((c) => /Voice by Microsoft$/.test(c.label)));
  assert.equal(choices(true).filter((c) => /Voice by Kokoro$/.test(c.label)).length, v.KOKORO_VOICES.length);
  assert.equal(choices(false, true).filter((c) => /Voice by Kyutai's Pocket TTS$/.test(c.label)).length, v.POCKET_VOICES.length);
});
