// NEON's own machines: the line of pieces they read, their keys, what happens
// when one goes quiet, and Microsoft standing in. No request leaves this test.
const { test, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const sent = [];
const env = { JOBS: { send: async (job) => void sent.push(job) } };
mock.module("@opennextjs/cloudflare", { namedExports: { getCloudflareContext: async () => ({ env }) } });
const edge = { voices: [] };
mock.module("../lib/audio-tools.ts", { namedExports: { currentLane: () => undefined, inLane: (_n, work) => work(), audioTools: async () => ({ fetch: async (url, init) => {
  if (url.endsWith("/join")) return new Response(mp3(1));
  edge.voices.push(JSON.parse(init.body).voice);
  return new Response("mp3");
} }) } });
mock.module("../lib/neon-plug.ts", { namedExports: { loadPlugs: async () => ({}), plugTag: () => null } });
const pieces = new Map();
const published = new Map();
mock.module("../lib/storage.ts", { namedExports: { getStorage: () => ({
  url: (id) => `/api/episodes/${id}/audio`,
  listPieces: async (job) => [...(pieces.get(job) ?? new Map())].map(([name, bytes]) => ({ name, size: bytes.length })),
  putPiece: async (job, name, bytes) => { if (!pieces.has(job)) pieces.set(job, new Map()); pieces.get(job).set(name, bytes); },
  getPiece: async (job, name) => pieces.get(job)?.get(name) ?? null,
  putChunks: async (id, chunks) => { const all = []; for await (const c of chunks) all.push(c); published.set(id, Buffer.concat(all)); },
  deletePieces: async (job) => void pieces.delete(job),
  put: async (key, bytes, contentType) => void published.set(key, { bytes, contentType }),
  get: async (key) => published.get(key) ?? null,
}) } });
let owner = null;
mock.module("../lib/token-owner.ts", { namedExports: { ownerId: async () => owner } });
mock.module("../sentry.server.config.ts", { namedExports: { captureServerException: () => {} } });

const { fresh, addShow } = require("./helpers/members.cjs");
const { saveMembershipConfig } = require("../lib/membership.ts");
const m = require("../lib/machine-jobs.ts");
const { cloneRenderStep, showUsesClone } = require("../lib/clone-render.ts");
const { narrateEpisode, claimNarrate, narrateState } = require("../lib/narrate-episode.ts");
const { mp3Seconds } = require("../lib/mp3.ts");
const next = require("../app/api/machine/next/route.ts");
const handIn = require("../app/api/machine/pieces/[id]/route.ts");
const cron = require("../app/api/cron/machine-jobs/route.ts");
const admin = require("../app/api/machines/route.ts");
const adminOne = require("../app/api/machines/[id]/route.ts");

/** Mono 44.1 kHz 128k frames, `seconds` long, each marked. */
function mp3(seconds, mark = 0, header = [0xff, 0xfb, 0x90, 0xc0]) {
  const frames = Math.max(1, Math.round((seconds * 44100) / 1152));
  const out = new Uint8Array(417 * frames);
  for (let i = 0; i < frames; i++) out.set([...header, mark], i * 417);
  return out;
}

const VOICE = "pocket:bookworm";
const LINE = "People are using computers to write songs, and I have counted every one of them. ";
const lines = (n) => Array.from({ length: n }, (_, i) => `Number ${i + 1}. ${LINE}`).join("");
const SCRIPT = `Al: ${lines(22)}\nRosa: Really?\nAl: ${lines(3)}`;
const HOSTS = [{ name: "Al", voice: VOICE }, { name: "Rosa", voice: "edge:en-US-AvaNeural" }];

let sql;
beforeEach(async () => {
  sql = await fresh({ live: false, machineShows: ["all"] });
  await sql`insert into app_settings (key, value) values ('voice_sample:bookworm', 'x')`;
  sent.length = 0;
  edge.voices = [];
  pieces.clear();
  published.clear();
  owner = null;
  process.env.CRON_SECRET = "cron";
});

let n = 0;
async function episode({ hosts = HOSTS, script = SCRIPT, slot = null, voice = null } = {}) {
  const id = `e${++n}`, run = `run${n}`;
  const show = await addShow("ann", { hosts, voice });
  await sql`insert into episodes (id, show_id, title, script, status) values (${id}, ${show}, 'One', ${script}, 'draft')`;
  await sql`insert into runs (id, show_id, episode_id, status, tts_provider, scheduled_for) values (${run}, ${show}, ${id}, 'running', 'queued', ${slot})`;
  const step = () => cloneRenderStep(id, run);
  const read = async () => {
    const [row] = await sql`select e.status, e.voices, r.status as run from episodes e join runs r on r.id = ${run} where e.id = ${id}`;
    return { ...row, voices: row.voices && JSON.parse(row.voices) };
  };
  return { id, run, show, step, read };
}

const post = (key, body, headers = {}) => new Request("https://neon.test/x", { method: "POST", headers: { authorization: `Bearer ${key}`, ...headers }, body });
async function machine(name = "The bat", { voices = ["bookworm"], after = 0 } = {}) {
  const { id, key } = await m.addMachine(sql, name, after);
  const ask = async (v = voices) => {
    const res = await next.POST(post(key, JSON.stringify({ voices: v })));
    return res.status === 200 ? res.json() : res.status;
  };
  const give = async (work, audio = mp3(work.text.length / 15, 7), over = {}) =>
    (await handIn.POST(post(over.key ?? key, audio, { "x-claim": over.claim ?? work.claim }), { params: Promise.resolve({ id: over.id ?? work.id }) })).status;
  await ask();
  return { id, key, ask, give };
}
const rows = () => sql`select * from machine_jobs order by position`;
const later = (minutes) => sql`update machine_jobs set created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at, ${`-${minutes} minutes`}), taken_until = strftime('%Y-%m-%dT%H:%M:%fZ', taken_until, ${`-${minutes} minutes`}), done_at = strftime('%Y-%m-%dT%H:%M:%fZ', done_at, ${`-${minutes} minutes`})`;
const rested = () => sql`update machines set resting_until = null`;
const quiet = (id, minutes) => sql`update machines set last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now',${`-${minutes} minutes`}) where id = ${id}`;
const minute = async () => (await cron.POST(new Request("https://neon.test", { method: "POST", headers: { authorization: "Bearer cron" } }))).json();
/** Runs what was queued, as the queue would. */
async function work() {
  for (let i = 0; sent.length && i < 20; i++) {
    const job = sent.shift();
    if (job.kind === "audio") await cloneRenderStep(job.episodeId, job.runId, undefined, { lane: job.lane });
    else await narrateEpisode(job.episodeId, job.redo, { correction: job.correction });
  }
}

test("an episode is read by a machine and a Microsoft voice, joined in order and published once", async () => {
  const bat = await machine();
  const e = await episode();
  assert.deepEqual(await e.step(), { complete: false, waiting: true });
  assert.equal(sent.length, 0, "nothing is queued while a machine has the work");
  assert.deepEqual(edge.voices, ["en-US-AvaNeural"]);
  const line = await rows();
  assert.equal(line.length, 4);
  assert.ok(line.every((r) => r.voice === "bookworm" && r.text.length <= 800 && r.parked === 1));

  for (let i = 0; i < 4; i++) {
    assert.equal(sent.length, 0);
    const w = await bat.ask();
    assert.deepEqual(Object.keys(w).sort(), ["claim", "id", "text", "voice"], "the words and the voice, nothing about the show or the person");
    assert.equal(w.text, line[i].text);
    assert.equal(await bat.give(w, mp3(w.text.length / 15, 10 + i)), 204);
  }
  assert.equal(await bat.ask(), 204);
  assert.equal(sent.length, 1, "the last piece sends for the next step");
  await work();
  assert.deepEqual(await e.read(), { status: "published", run: "done", voices: { by: ["pocket", "edge"], instead_of: null } });
  const marks = published.get(e.id).filter((_, i) => i % 417 === 4);
  assert.deepEqual([...new Set(marks)], [10, 11, 12, 0, 13], "every piece in its place");
  assert.deepEqual(await rows(), []);
  assert.equal(pieces.size, 0);
});

test("only shows on the list go to the machines; the rest are read by Microsoft from the start", async () => {
  await machine();
  await saveMembershipConfig({ machineShows: [] });
  const e = await episode();
  for (let i = 0; i < 3 && !(await e.step()).complete; i++);
  assert.deepEqual((await e.read()).voices, { by: ["edge"], instead_of: "pocket" });
  assert.deepEqual([...new Set(edge.voices)], ["en-US-BrianNeural", "en-US-AvaNeural"]);
  await saveMembershipConfig({ machineShows: [e.show] });
  assert.equal(await m.machinesMayRead(e.show), true);
  assert.equal(await m.machinesMayRead("show-other"), false);
  assert.match((await saveMembershipConfig({ machineShows: ["a b"] })).error, /machineShows/);
});

test("no machine on, or none with this voice: Microsoft reads it, and nothing waits", async () => {
  const bat = await machine("The bat", { voices: ["sheddy"] });
  const one = await episode();
  assert.equal((await one.step()).complete, true);
  assert.equal((await one.read()).voices.instead_of, "pocket");
  await bat.ask(["bookworm"]);
  await quiet(bat.id, 4);
  const two = await episode();
  assert.equal((await two.step()).complete, true);
  assert.deepEqual(await rows(), []);
});

test("a machine that goes quiet loses its piece to the next one, and can't hand it in any more", async () => {
  const bat = await machine();
  const rig = await machine("omarchy");
  const e = await episode();
  await e.step();
  const lost = await bat.ask();
  assert.notEqual((await rig.ask()).text, lost.text);
  await later(6);
  await rig.ask();
  await rested();
  const again = await rig.ask();
  assert.equal(again.text, lost.text, "the oldest first");
  assert.notEqual(again.claim, lost.claim);
  assert.equal(await bat.give(lost), 409);
  assert.equal(await rig.give(again), 204);
  for (let w; (w = await rig.ask()) !== 204;) assert.equal(await rig.give(w), 204);
  await work();
  assert.deepEqual((await e.read()).voices, { by: ["pocket", "edge"], instead_of: null });
});

test("every machine off half way: Microsoft reads the whole episode, not half", async () => {
  const bat = await machine();
  const e = await episode();
  await e.step();
  assert.equal(await bat.give(await bat.ask()), 204);
  await bat.ask();
  assert.deepEqual(await minute(), { sent: 0 }, "still working on it");
  await later(6);
  await quiet(bat.id, 6);
  assert.deepEqual(await minute(), { sent: 1 });
  assert.deepEqual(await minute(), { sent: 0 }, "sent on once");
  await work();
  assert.deepEqual(await e.read(), { status: "published", run: "done", voices: { by: ["edge"], instead_of: "pocket" } });
  assert.ok(!published.get(e.id).some((b, i) => i % 417 === 4 && b === 7), "none of the machine's audio is left in it");
  assert.deepEqual(await rows(), []);
});

test("a piece that keeps failing, a stuck line, a long wait and a slot that is close all end the wait", async () => {
  const bat = await machine();
  const out = (e, slot = null) => m.machinesOut(sql, e.run, [VOICE], { showId: e.show, slot });
  const failing = await episode();
  await failing.step();
  await bat.ask();
  assert.equal(await bat.ask(), 204, "it dropped one: a minute's rest");
  // A turn that drops it, then a turn that gets it.
  for (let i = 0; i < 3; i++) { await rested(); await bat.ask(); }
  assert.equal(await out(failing), null, "it may still finish the third try");
  await rested();
  await bat.ask();
  assert.equal(await out(failing), "a piece kept failing");
  await sql`delete from machine_jobs`;

  const stuck = await episode();
  await stuck.step();
  await later(16);
  await bat.ask();
  assert.equal(await out(stuck), "nothing has come back");
  await sql`update machines set last_done_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`;
  assert.equal(await out(stuck), null, "others' pieces come back: it is only busy");
  await later(110);
  assert.equal(await out(stuck), "the line is too long");
  await sql`delete from machine_jobs`;

  const at = (min) => new Date(Date.now() + min * 60_000).toISOString();
  assert.equal(await out(stuck, at(10)), "it is almost time");
  assert.equal(await out(stuck, at(40)), null);
  assert.equal(await out(stuck, at(-10)), null, "already late: its own voice is worth the wait");
});

test("waiting recordings aren't taken for dead, and cancelled ones aren't read", async () => {
  const bat = await machine();
  const e = await episode();
  await e.step();
  await sql`update runs set heartbeat_at = '2020-01-01T00:00:00.000Z' where id = ${e.run}`;
  await minute();
  const [{ heartbeat_at }] = await sql`select heartbeat_at from runs where id = ${e.run}`;
  assert.ok(Date.now() - Date.parse(heartbeat_at) < 60_000);
  await sql`update runs set status = 'cancelled' where id = ${e.run}`;
  assert.equal(await bat.ask(), 204);
  await minute();
  assert.deepEqual(await rows(), []);
});

test("a last piece nobody acted on is noticed; one that comes before the wait begins isn't lost", async () => {
  const bat = await machine();
  const e = await episode({ hosts: [], voice: VOICE, script: LINE });
  await e.step();
  assert.equal(await bat.give(await bat.ask()), 204);
  sent.length = 0; // the message was lost
  assert.deepEqual(await minute(), { sent: 0 });
  await later(11);
  assert.deepEqual(await minute(), { sent: 1 });
  await work();
  assert.equal((await e.read()).run, "done");

  const quick = await episode({ hosts: [], voice: VOICE, script: LINE });
  await m.lineUp(sql, quick.run, quick.id, { kind: "audio", runId: quick.run, episodeId: quick.id }, [{ id: "0-x", position: 0, line: { text: LINE, voice: VOICE } }]);
  await bat.give(await bat.ask());
  assert.equal(sent.length, 0, "not waiting yet");
  assert.equal(await m.park(sql, quick.run), false, "so the recording goes straight on");
});

test("two machines asking at the same moment never get the same piece", async () => {
  const all = await Promise.all(["a", "b", "c", "d"].map((name) => machine(name)));
  const e = await episode();
  await e.step();
  const got = await Promise.all(all.map((x) => x.ask()));
  assert.equal(new Set(got.map((w) => w.id)).size, 4);
});

test("a machine that only helps out gets what has waited long enough", async () => {
  await machine();
  const vps = await machine("The VPS", { after: 180 });
  const e = await episode();
  await e.step();
  assert.equal(await vps.ask(), 204);
  await later(4);
  assert.equal(typeof (await vps.ask()).text, "string");
});

test("keys: wrong, switched off, someone else's piece or claim, and the key itself is never kept", async () => {
  const bat = await machine();
  const rig = await machine("omarchy");
  const e = await episode();
  await e.step();
  const w = await bat.ask();
  for (const bad of ["", "nope", `neonm_${"0".repeat(64)}`, bat.key.slice(0, -1), `${bat.key}0`]) {
    assert.equal((await next.POST(post(bad, JSON.stringify({ voices: ["bookworm"] })))).status, 401);
    assert.equal(await bat.give(w, undefined, { key: bad }), 401);
  }
  assert.equal(await rig.give(w), 409, "another machine's piece");
  assert.equal(await bat.give(w, undefined, { claim: "0".repeat(32) }), 409);
  assert.equal(await bat.give(w, undefined, { claim: "" }), 409);
  assert.ok(!JSON.stringify(await sql`select * from machines`).includes(bat.key));
  assert.ok(!JSON.stringify(await m.listMachines(sql)).match(/neonm_|key/));

  await m.changeMachine(sql, bat.id, { enabled: false });
  assert.equal(await bat.ask(), 401);
  assert.equal(await bat.give(w), 401);
  assert.equal((await rig.ask()).text, w.text, "its piece goes back in line at once");
  await m.changeMachine(sql, bat.id, { enabled: true });
  assert.notEqual(await bat.ask(), 401);
});

test("only audio that fits the words is kept", async () => {
  const bat = await machine();
  const e = await episode();
  await e.step();
  const w = await bat.ask();
  const good = mp3(w.text.length / 15);
  const bad = {
    "a web page": new TextEncoder().encode("<html><script>alert(1)</script></html>"),
    "a wav": new TextEncoder().encode("RIFF1234WAVEfmt "),
    empty: new Uint8Array(0),
    stereo: mp3(50, 0, [0xff, 0xfb, 0x90, 0x00]),
    "another sample rate": mp3(50, 0, [0xff, 0xfb, 0x94, 0xc0]),
    "something hidden after the audio": Buffer.concat([good, Buffer.from("<script>")]),
    "something hidden inside it": Buffer.concat([good.subarray(0, 834), Buffer.from("<script>"), good.subarray(834)]),
    "a second of audio": mp3(1),
    "an hour of audio": mp3(260),
  };
  for (const [what, audio] of Object.entries(bad)) assert.equal(await bat.give(w, audio), 422, what);
  assert.equal(await bat.give(w, new Uint8Array(m.PIECE_MAX_BYTES + 1)), 413);
  assert.equal(pieces.get(e.run)?.size, 1, "only Microsoft's piece is saved");
  assert.equal(await bat.give(w, good), 204);
  assert.equal(await bat.give(w, good), 409, "once");
  const [saved] = [...pieces.get(e.run)].filter(([name]) => name.includes("_pocket_"));
  assert.ok(Math.abs(mp3Seconds(saved[1]) - w.text.length / 15) < 0.1);
});

test("Redo audio goes through the line too", async () => {
  const bat = await machine();
  const e = await episode({ hosts: [], voice: VOICE, script: lines(12) });
  await sql`update runs set status = 'done' where id = ${e.run}`;
  await sql`update episodes set audio_url = 'old', status = 'published' where id = ${e.id}`;
  assert.equal(await claimNarrate(e.id), true);
  assert.deepEqual(await narrateEpisode(e.id, true), { ok: true, complete: false });
  assert.equal(sent.length, 0);
  assert.equal((await narrateState(e.id)).state, "running");
  await minute();
  for (let w; (w = await bat.ask()) !== 204;) assert.equal(await bat.give(w), 204);
  await work();
  assert.equal((await narrateState(e.id)).state, "idle");
  assert.equal((await e.read()).voices.by[0], "pocket");
  assert.deepEqual(await rows(), []);
});

test("a show with such a voice always records in the background", () => {
  assert.equal(showUsesClone({ voice_id: VOICE }), true);
  assert.equal(showUsesClone({ hosts: HOSTS }), true);
  assert.equal(showUsesClone({ hosts: [HOSTS[1]] }), false);
});

test("machines are added and switched off by owners only, on the website only", async () => {
  const add = (body) => admin.POST(new Request("https://neon.test", { method: "POST", body: JSON.stringify(body) }));
  const one = (id, body) => adminOne.PATCH(new Request("https://neon.test", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
  for (const res of [await admin.GET(), await add({ name: "The bat" }), await one("x", { enabled: false })]) assert.equal(res.status, 403);
  owner = "boss";
  assert.equal((await add({ name: "<b>" })).status, 400);
  assert.equal((await add({ name: "The bat", helps_after: -1 })).status, 400);
  const made = await (await add({ name: "The bat", helps_after: 60 })).json();
  assert.match(made.key, /^neonm_[0-9a-f]{64}$/);
  const { machines } = await (await admin.GET()).json();
  assert.deepEqual(machines.map((x) => [x.name, x.enabled, x.helps_after, x.working]), [["The bat", true, 60, false]]);
  assert.equal((await one(made.id, {})).status, 400);
  assert.equal((await one("nope", { enabled: false })).status, 404);
  assert.equal((await one(made.id, { enabled: false })).status, 200);
  const { bearerForbiddenPath } = require("../lib/api-tokens.ts");
  assert.ok(bearerForbiddenPath("/api/machines", "GET") && bearerForbiddenPath(`/api/machines/${made.id}`, "PATCH"));
  assert.equal((await cron.POST(new Request("https://neon.test", { method: "POST" }))).status, 401);
});

test("switching a machine off stops what it had under way and what it already read", async () => {
  const bat = await machine();
  const rig = await machine("omarchy");
  const e = await episode();
  await e.step();
  assert.equal(await bat.give(await bat.ask()), 204);
  // Sends the rest of its audio, or of its question, only after it is switched off.
  const slowly = (bytes) => {
    let finish;
    const gate = new Promise((r) => (finish = r));
    const body = new ReadableStream({ async pull(c) { await gate; c.enqueue(bytes); c.close(); } });
    return { body, finish };
  };
  const req = (stream, headers = {}) => new Request("https://neon.test/x", { method: "POST", duplex: "half", headers: { authorization: `Bearer ${bat.key}`, ...headers }, body: stream });
  const held = await bat.ask();
  const audio = slowly(mp3(held.text.length / 15, 7));
  const question = slowly(new TextEncoder().encode(JSON.stringify({ voices: ["bookworm"] })));
  const giving = handIn.POST(req(audio.body, { "x-claim": held.claim }), { params: Promise.resolve({ id: held.id }) });
  const asking = next.POST(req(question.body));
  await new Promise((r) => setTimeout(r, 20));
  const before = [...pieces.values()].flat().length;
  await m.changeMachine(sql, bat.id, { enabled: false });
  audio.finish();
  question.finish();
  assert.equal((await giving).status, 409);
  assert.equal((await asking).status, 204);
  assert.equal([...pieces.values()].flat().length, before, "nothing more was saved");
  assert.equal(await m.machinesOut(sql, e.run, [VOICE], { showId: e.show, slot: null }), "a piece kept failing", "what it read isn't used");
  await rig.ask();
});

test("one claim saves one file, however many times it is sent", async () => {
  const bat = await machine();
  const e = await episode();
  await e.step();
  const w = await bat.ask();
  const got = await Promise.all([14, 15, 16].map((pace) => bat.give(w, mp3(w.text.length / pace, 7))));
  assert.deepEqual(got.sort(), [204, 409, 409]);
});

test("one endless word is cut into pieces a machine can read in time", async () => {
  const { planPieces } = require("../lib/episode-pieces.ts");
  const list = await planPieces("x".repeat(5000), VOICE, null);
  assert.ok(list.length >= 6 && list.every((p) => p.line.text.length <= 800));
});

test("a machine with nothing to do reads the sample of a voice, once", async () => {
  const { POCKET_SAMPLE } = require("../lib/voices.ts");
  const bat = await machine();
  const e = await episode({ hosts: [], voice: VOICE, script: LINE });
  await e.step();
  await sql`delete from app_settings where key = 'voice_sample:bookworm'`;
  assert.equal((await bat.ask()).text, LINE.trim(), "an episode goes first");
  await rested();
  const later = await m.addMachine(sql, "omarchy", 0);
  const ask = async () => { const r = await next.POST(post(later.key, JSON.stringify({ voices: ["bookworm", "stranger"] }))); return r.status === 200 ? r.json() : r.status; };
  const work = await ask();
  assert.deepEqual([work.voice, work.text], ["bookworm", POCKET_SAMPLE]);
  assert.equal(await m.voiceSample(sql, VOICE), null);
  await minute();
  assert.equal(await bat.give(work, undefined, { key: later.key }), 204);
  assert.equal((await m.voiceSample(sql, VOICE)).contentType, "audio/mpeg");
  assert.equal(await ask(), 204, "made once, and never for a voice that isn't NEON's");
  await m.changeMachine(sql, later.id, { enabled: false });
  assert.equal(await m.voiceSample(sql, VOICE), null, "gone with the machine that read it");
});

test("a recording that is started again leaves out what a switched-off machine read", async () => {
  const bat = await machine();
  const rig = await machine("omarchy");
  const e = await episode();
  await e.step();
  const first = await bat.ask();
  assert.equal(await bat.give(first), 204);
  // The recording fails and leaves the line; its saved audio stays.
  await sql`update runs set status = 'failed' where id = ${e.run}`;
  await minute();
  assert.deepEqual(await rows(), []);
  await m.changeMachine(sql, bat.id, { enabled: false });
  await sql`update runs set status = 'running' where id = ${e.run}`;
  await e.step();
  const again = [];
  for (let w; (w = await rig.ask()) !== 204;) { again.push(w.text); assert.equal(await rig.give(w, mp3(w.text.length / 15, 9)), 204); }
  assert.ok(again.includes(first.text), "read again by the other machine");
  await work();
  assert.equal((await e.read()).status, "published");
  assert.ok(!published.get(e.id).some((b, i) => i % 417 === 4 && b === 7), "none of the switched-off machine's audio is in it");
});
