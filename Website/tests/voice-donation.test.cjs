// Members giving their voice to NEON: the yes, the sound, who may hear it, and
// what taking it back does everywhere.
const { test, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

let script = true; // what the script check answers
let asked = [];
mock.module("@opennextjs/cloudflare", { namedExports: { getCloudflareContext: async () => ({ env: {} }) } });
mock.module("../sentry.server.config.ts", { namedExports: { captureServerException: () => {} } });
mock.module("../lib/voice-donation-script.ts", { namedExports: { voicesMayRead: async (text, donors) => { asked.push({ text, donors }); return script; } } });

const { fresh, addShow } = require("./helpers/members.cjs");
const v = require("../lib/voice-donation.ts");
const words = require("../lib/voice-donation-words.ts");
const { freshLines, readTheLine } = require("../lib/voice-donation-lines.ts");
const wav = require("../lib/voice-donation-wav.ts");
const m = require("../lib/machine-jobs.ts");
const { castVoices } = require("../lib/voice-stand-in.ts");
const { deleteAccount } = require("../lib/account.ts");
const { voiceLabel, donatedVoice } = require("../lib/voices.ts");

/** Storage that shows what is in it. */
function shelf() {
  const jobs = new Map();
  const gone = [];
  const of = (job) => jobs.get(job) ?? jobs.set(job, new Map()).get(job);
  return {
    jobs,
    putPiece: async (job, name, bytes) => void of(job).set(name, bytes),
    getPiece: async (job, name) => of(job).get(name) ?? null,
    listPieces: async (job) => [...of(job)].map(([name, b]) => ({ name, size: b.length })),
    deletePiece: async (job, name) => void of(job).delete(name),
    deletePieces: async (job) => void jobs.delete(job),
    delete: async (key) => void gone.push(key),
    gone,
  };
}
const talk = (seconds = 4, { loud = 0.3, noise = 0 } = {}) => wav.toWav(Int16Array.from({ length: seconds * wav.RATE }, (_, i) => {
  const t = i / wav.RATE;
  return Math.round(32767 * Math.max(-1, Math.min(1, loud * Math.max(0, Math.sin(t * 9)) * Math.sin(t * 900) + noise * Math.sin(t * 1300))));
}));
const yes = { wording: words.agreementText(["politics", "swearing"]), about_me: true, agree: true, state: "Ohio", name: "Margaret Ann Doe", limits: ["politics", "swearing", "nonsense"] };
const hears = (db, user) => async () => (await v.donationOfUser(db, user)).lines.find((l) => !l.state)?.text ?? "";

let sql, store;
beforeEach(async () => {
  sql = await fresh({ live: false, machineShows: ["all"] });
  store = shelf();
  script = true;
  asked = [];
  process.env.VOICE_DONATIONS = "on";
});

async function machine(name = "The bat") {
  const { key } = await m.addMachine(sql, name, 0);
  return m.machineFor(sql, `Bearer ${key}`);
}
/** Signs, reads and has the copy made by a machine. */
async function recorded(user) {
  const id = await v.sign(sql, user, yes);
  for (let n = 0; n < 4; n++) await v.saveLine(sql, store, user, n, talk(), hears(sql, user));
  await v.makeCopy(sql, store, user);
  const bat = await machine(`bat ${user}`);
  const work = await m.takeNext(sql, bat, [], true);
  assert.equal(work.text, v.SAMPLE);
  const { recording, piece } = await m.startSaving(sql, bat, work.id, work.claim);
  await store.putPiece(recording, `${piece}_9000_pocket`, new Uint8Array([1, 2, 3]));
  await m.handedIn(sql, bat, work.id);
  return id;
}
async function given(user = "ann", over = {}) {
  const id = await recorded(user);
  await v.give(sql, user, { credit: "Marge from Toledo", sound: "Warm", stand_in: "woman", ...over });
  assert.equal(await v.letIn(sql, id), true);
  return id;
}
const refuses = (run, pattern) => assert.rejects(run, (err) => err instanceof v.DonationError && pattern.test(err.message));

test("the lines are new each time, and only reading them counts", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const lines = freshLines();
    assert.equal(new Set(lines).size, 4);
    for (const line of lines) {
      seen.add(line);
      const said = line.split(" ").length;
      assert.ok(said >= 11 && said <= 26, line);
      assert.equal(readTheLine(line, line.toUpperCase().replace(/[.,?]/g, "")), true, line);
      assert.equal(readTheLine(line, `um ${line}`), true, "a small slip is fine");
    }
    assert.equal(readTheLine(lines[0], lines[1]), false);
  }
  assert.ok(seen.size > 500, "hardly ever the same line twice");
  const line = "Every Monday in March, the whole street smells of peach pie, and nobody ever asks why.";
  assert.equal(readTheLine(line, "every friday in october the whole street smells of tomato soup and nobody ever asks why"), false, "an old recording of the same sentence");
  assert.equal(readTheLine(line, "every monday in march the whole street smells of peach pies and nobody ever ask why"), true);
  assert.equal(readTheLine(line, ""), false);
  assert.equal(readTheLine(line, `${line} ${line} and then some more words that go on for a while`), false);
});

test("only plain sound that can be heard is kept", async () => {
  assert.equal(wav.fromWav(talk()).length, 4 * wav.RATE);
  const bent = talk();
  bent[24] ^= 1;
  for (const bad of [new Uint8Array(0), new Uint8Array(44), new TextEncoder().encode("RIFF not really a sound file at all, but long enough to look at"), bent, talk().subarray(0, 5001), new Uint8Array([...talk(2), 9, 9])]) assert.equal(wav.fromWav(bad), null);
  const says = (w) => wav.soundProblem(wav.fromWav(w));
  assert.equal(says(talk()), null);
  assert.match(says(talk(1)), /short/);
  assert.match(says(talk(16)), /long/);
  assert.match(says(talk(4, { loud: 0.003 })), /barely/);
  assert.match(says(talk(4, { loud: 0.1, noise: 0.1 })), /noise/);
  assert.match(says(talk(4, { loud: 5 })), /loud/);
  const clip = wav.joinLines(Array.from({ length: 4 }, () => wav.fromWav(talk(14))));
  assert.equal(clip.length, wav.CLIP_SECONDS * wav.RATE, "never more than the model listens to");
});

test("nothing is recorded before a real yes, and the yes is kept word for word", async () => {
  await refuses(() => v.saveLine(sql, store, "ann", 0, talk(), async () => ""), /nothing to record/);
  await refuses(() => v.sign(sql, "ann", { ...yes, about_me: false }), /both boxes/);
  await refuses(() => v.sign(sql, "ann", { ...yes, agree: "true" }), /both boxes/);
  await refuses(() => v.sign(sql, "ann", { ...yes, wording: words.agreementText(["politics"]) }), /have changed/);
  await refuses(() => v.sign(sql, "ann", { ...yes, state: "Illinois" }), /Illinois/);
  await refuses(() => v.sign(sql, "ann", { ...yes, state: "Outside the US" }), /United States/);
  await refuses(() => v.sign(sql, "ann", { ...yes, state: "Atlantis" }), /state/);
  await refuses(() => v.sign(sql, "ann", { ...yes, name: "Marge" }), /first and last/);
  assert.equal((await sql`select * from donation_agreements`).length, 0);
  const id = await v.sign(sql, "ann", yes);
  await refuses(() => v.sign(sql, "ann", yes), /already have a voice/);
  const all = await sql`select * from donation_agreements`;
  assert.equal(all.length, 1);
  assert.deepEqual([all[0].donation_id, all[0].signed_name, all[0].state, all[0].version], [id, "Margaret Ann Doe", "Ohio", words.AGREEMENT_VERSION]);
  for (const point of words.AGREEMENT.flatMap((s) => s.points)) assert.ok(all[0].wording.includes(point));
  assert.ok(all[0].wording.includes("Keep my voice out of: politics, swearing.") && all[0].wording.includes(words.ABOUT_ME) && all[0].wording.includes(words.I_AGREE));
});

test("wrong words are asked for again, and after three tries a person decides", async () => {
  await v.sign(sql, "ann", yes);
  const other = async () => "I am reading something else entirely today my friends";
  await refuses(() => v.saveLine(sql, store, "ann", 0, talk(), other), /word for word/);
  await refuses(() => v.saveLine(sql, store, "ann", 0, talk(), other), /word for word/);
  assert.equal(store.jobs.size, 0, "nothing of it was kept");
  assert.equal((await v.saveLine(sql, store, "ann", 0, talk(), other)).state, "mismatch");
  assert.equal((await v.saveLine(sql, store, "ann", 1, talk(), async () => null)).state, "unchecked");
  await refuses(() => v.saveLine(sql, store, "ann", 7, talk(), other), /nothing to record/);
  await refuses(() => v.makeCopy(sql, store, "ann"), /all four/);
});

test("a machine gets the clip only with the piece it holds, and only if it can copy", async () => {
  const id = await v.sign(sql, "ann", yes);
  for (let n = 0; n < 4; n++) await v.saveLine(sql, store, "ann", n, talk(), hears(sql, "ann"));
  assert.equal(await v.copyState(sql, await v.donationById(sql, id)), "none");
  await v.makeCopy(sql, store, "ann");
  assert.equal(await v.copyState(sql, await v.donationById(sql, id)), "off");
  const [bat, vps] = [await machine("bat"), await machine("vps")];
  assert.equal(await m.takeNext(sql, vps, ["x"]), null, "one that can't copy");
  assert.equal(await m.takeNext(sql, vps, m.voicesIn({ voices: [`donated-${id}`] })), null, "saying it has the voice doesn't help");
  const work = await m.takeNext(sql, bat, ["x"], true);
  assert.equal(work.voice, `donated-${id}`);
  assert.equal(await v.copyState(sql, await v.donationById(sql, id)), "waiting");
  assert.equal(await v.clipForMachine(sql, store, vps.id, work.id, work.claim), null);
  assert.equal(await v.clipForMachine(sql, store, bat.id, work.id, "f".repeat(32)), null);
  const clip = await v.clipForMachine(sql, store, bat.id, work.id, work.claim);
  assert.ok(wav.fromWav(clip).length <= 30 * wav.RATE);
  await v.takeBack(sql, store, id, { status: "taken_back", why: "x" });
  assert.equal(await v.clipForMachine(sql, store, bat.id, work.id, work.claim), null);
  assert.equal(await m.startSaving(sql, bat, work.id, work.claim), null, "a late piece isn't kept");
});

test("nobody can pick a voice before a person listened, or the donor gave it", async () => {
  const id = await recorded("ann");
  const show = await addShow("bo", { hosts: [{ name: "Dottie", voice: "edge:en-US-AvaNeural" }, { name: "Al", voice: "edge:en-US-GuyNeural" }], voice: "edge:en-US-AvaNeural" });
  assert.equal(await v.letIn(sql, id), false, "not given yet");
  await refuses(() => v.useVoice(sql, id, show, 0), /can't be picked/);
  await refuses(() => v.give(sql, "ann", { credit: "margaret ann doe", stand_in: "woman" }), /full name/);
  await refuses(() => v.give(sql, "ann", { credit: "see www.x.com", stand_in: "woman" }), /links/);
  await refuses(() => v.give(sql, "bo", { credit: "Bo" }), /Listen/);
  await v.give(sql, "ann", { credit: " Marge <b>from Toledo ", stand_in: "woman" });
  assert.deepEqual(await v.library(sql), []);
  await refuses(() => v.useVoice(sql, id, show, 0), /can't be picked/);
  assert.equal(await v.letIn(sql, id), true);
  assert.equal((await v.library(sql))[0].credit, "Marge b from Toledo");
  await v.useVoice(sql, id, show, 1);
  await refuses(() => v.useVoice(sql, id, show, 0), /already has that voice/);
  const [row] = await sql`select voice_id, hosts from shows where id = ${show}`;
  assert.deepEqual([row.voice_id, row.hosts[1].voice], ["edge:en-US-AvaNeural", donatedVoice(id)]);
  assert.equal(voiceLabel(donatedVoice(id)), "Donated voice");
  assert.deepEqual((await v.usesOf(sql, id)).map((u) => [u.show_id, u.episodes, u.now]), [[show, 0, true]]);
});

/** An episode of a show with this voice, waiting for a machine. */
async function episode(id, hosts) {
  const show = await addShow("bo", { hosts, voice: donatedVoice(id) });
  await sql`insert into episodes (id, show_id, title, script, status) values ('e1', ${show}, 'One', 'x', 'draft')`;
  await sql`insert into runs (id, show_id, episode_id, status) values ('r1', ${show}, 'e1', 'running')`;
  const cast = { voiceId: donatedVoice(id), hosts: hosts ?? null };
  return { show, cast, who: () => castVoices("r1", cast, "Dottie: Hello there.", sql, { showId: show }) };
}

test("a script the donor didn't want, or that couldn't be checked, is read by a stand-in", async () => {
  const id = await given();
  await m.takeNext(sql, await machine(), [], true);
  const { who } = await episode(id);
  const good = await who();
  assert.deepEqual([good.voiceId, good.out, good.donated], [donatedVoice(id), null, [id]]);
  assert.deepEqual(asked[0].donors, [{ limits: ["politics", "swearing"] }]);
  await who();
  assert.equal(asked.length, 1, "asked once for each script");
  await v.addLimits(sql, store, id, ["ads"]);
  script = false;
  const bad = await who();
  assert.equal(asked.length, 2, "and again when the donor's wishes change");
  assert.equal(bad.out, "pocket");
  assert.equal(bad.donated, undefined);
  assert.match(bad.voiceId, /^edge:en-US-(Ava|Emma|Jenny|Aria|Michelle)Neural$/, "a woman's voice for a woman's voice");
  await v.addLimits(sql, store, id, []);
  assert.deepEqual((await v.donationById(sql, id)).limits, ["politics", "swearing", "ads"], "never of less");
});

test("taking it back stops new work at once, even with every piece in, and empties the folder", async () => {
  const id = await given();
  const bat = await machine();
  await m.takeNext(sql, bat, [], true);
  const { who, show } = await episode(id, [{ name: "Dottie", voice: donatedVoice(id) }, { name: "Al", voice: "edge:en-US-AvaNeural" }]);
  await who();
  await m.lineUp(sql, "r1", "e1", { kind: "audio", runId: "r1", episodeId: "e1" }, [0, 1].map((n) => ({ id: `${n}-a`, position: n, line: { text: "Hello there.", voice: donatedVoice(id) } })));
  assert.equal(await m.park(sql, "r1"), true);
  const work = await m.takeNext(sql, bat, [], true);
  assert.ok(await v.clipForMachine(sql, store, bat.id, work.id, work.claim));
  assert.ok((await store.listPieces(v.folderOf(id))).length >= 5);

  assert.equal(await v.takeBack(sql, store, id, { status: "taken_back", why: "the donor took it back" }), true);
  assert.equal(await v.takeBack(sql, store, id, { status: "taken_back", why: "again" }), false);
  assert.deepEqual(await store.listPieces(v.folderOf(id)), []);
  assert.equal(await v.clipForMachine(sql, store, bat.id, work.id, work.claim), null);
  assert.equal(await m.takeNext(sql, bat, [], true), null, "nobody gets work in it");
  assert.deepEqual(await m.tendLine(sql), [{ kind: "audio", runId: "r1", episodeId: "e1" }], "the episode goes on");
  const now = await who();
  assert.equal(now.out, "pocket");
  const [row] = await sql`select voice_id, hosts from shows where id = ${show}`;
  assert.ok(!JSON.stringify(row).includes(id), "no show has it any more");
  assert.notEqual(row.hosts[0].voice, "edge:en-US-AvaNeural", "and not the other host's voice either");
  assert.equal(row.voice_id, row.hosts[0].voice);
  const [paper] = await sql`select ended_at, ended_why, signed_name from donation_agreements`;
  assert.deepEqual([paper.ended_why, paper.signed_name], ["the donor took it back", "Margaret Ann Doe"]);
  assert.ok(paper.ended_at);
  const gone = await v.donationById(sql, id);
  assert.deepEqual([gone.lines, gone.copy_piece, gone.credit, await v.soundOf(store, gone, "recording")], [[], null, null, null]);

  // Every piece came in before it was taken back: still nothing new is made with it.
  await sql`update machine_jobs set state = 'done'`;
  assert.match(await m.machinesOut(sql, "r1", [donatedVoice(id)], { showId: show }), /isn't given/);

  // Something was still on its way in: the folder is looked at again until it stays empty.
  await store.putPiece(v.folderOf(id), "copy-late_1_pocket", new Uint8Array(3));
  await v.tendDonations(sql, store);
  assert.deepEqual(await store.listPieces(v.folderOf(id)), []);
  assert.equal((await sql`select done_at from donation_wipes`)[0].done_at, null, "too early to be sure");
  await sql`update donation_wipes set asked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-11 minutes')`;
  await v.tendDonations(sql, store);
  assert.ok((await sql`select done_at from donation_wipes`)[0].done_at);
  assert.ok(await v.sign(sql, "ann", yes), "they can start over");
});

test("a line that arrives while the voice is being taken back isn't kept", async () => {
  const id = await v.sign(sql, "ann", yes);
  const slow = async () => {
    await v.takeBack(sql, store, id, { status: "taken_back", why: "x" });
    return null;
  };
  await refuses(() => v.saveLine(sql, store, "ann", 0, talk(), slow), /nothing to record/);
  assert.deepEqual(await store.listPieces(v.folderOf(id)), []);
});

test("a pause holds it for everyone, and only who paused it starts it again", async () => {
  const id = await given();
  await m.takeNext(sql, await machine(), [], true);
  const { who, show } = await episode(id);
  assert.equal((await who()).out, null);
  assert.equal(await v.pause(sql, store, id, "donor"), true);
  assert.equal((await who()).out, "pocket");
  assert.ok(JSON.stringify(await sql`select voice_id from shows where id = ${show}`).includes(id), "the show keeps it for later");
  assert.deepEqual(await v.library(sql), []);
  assert.equal(await v.resume(sql, id, "neon"), false, "NEON can't start what the donor stopped");
  assert.equal(await v.resume(sql, id, "donor"), true);
  await v.pause(sql, store, id, "neon");
  assert.equal(await v.resume(sql, id, "donor"), false);
  assert.equal(await v.resume(sql, id, "neon"), true);
});

test("a report waits for a person, and stops the voice when someone says it is theirs", async () => {
  const id = await given();
  const is = async () => (await v.donationById(sql, id)).status;
  await refuses(() => v.report(sql, store, id, { reason: "because" }, null), /what's wrong/);
  assert.equal(await v.report(sql, store, id, { reason: "mine" }, null), false);
  assert.equal(await is(), "in_use", "not on the word of someone who isn't signed in");
  assert.equal(await v.report(sql, store, id, { reason: "harmful", note: "x".repeat(900), episode_id: "' or 1=1" }, "bo"), false);
  assert.equal(await is(), "in_use");
  assert.equal(await v.report(sql, store, id, { reason: "mine" }, "bo"), true);
  assert.equal(await is(), "paused");
  const open = await v.openReports(sql);
  assert.deepEqual(open.map((r) => [r.reason, r.episode_id, r.note?.length ?? 0]).sort(), [["harmful", null, 500], ["mine", null, 0], ["mine", null, 0]]);
  for (let i = 0; i < 40; i++) await v.report(sql, store, id, { reason: "other" }, null);
  for (let i = 0; i < 5; i++) await v.report(sql, store, id, { reason: "harmful" }, "bo");
  assert.equal((await sql`select count(*) as n from donation_reports`)[0].n, 13, "however often it is pressed");
  await v.closeReports(sql, id, (await v.openReports(sql)).map((r) => r.id));
  await v.closeReports(sql, id, (await v.openReports(sql)).map((r) => r.id));
  assert.deepEqual(await v.openReports(sql), []);
  assert.equal(await v.report(sql, store, "0".repeat(32), { reason: "mine" }, "bo"), false, "says nothing about a voice that isn't there");
});

test("the name comes off every episode with the voice", async () => {
  const id = await given();
  const used = JSON.stringify({ by: ["pocket"], instead_of: null, donated: [id] });
  assert.deepEqual(await v.creditsFor(sql, used), [{ id, credit: "Marge from Toledo" }]);
  assert.deepEqual(await v.creditsFor(sql, JSON.stringify({ by: ["edge"] })), []);
  await v.takeBack(sql, store, id, { status: "taken_back", why: "x" });
  assert.deepEqual(await v.creditsFor(sql, used), [{ id, credit: null }]);
});

test("turned down: the donor hears why, and the sound is gone", async () => {
  const id = await recorded("ann");
  await v.give(sql, "ann", { credit: "Marge", stand_in: "woman" });
  await refuses(() => v.turnDown(sql, store, id, "no reason"), /why/);
  assert.equal(await v.turnDown(sql, store, id, "several"), true);
  const now = await v.donationOfUser(sql, "ann");
  assert.deepEqual([now.status, now.why], ["turned_down", "We heard more than one person."]);
  assert.deepEqual(await store.listPieces(v.folderOf(id)), []);
});

test("a deleted account takes its voice along, and only the signed page stays", async () => {
  const id = await given();
  const show = await addShow("bo", { voice: donatedVoice(id) });
  await v.takeBackAll(sql, store, "ann", "the account was deleted");
  await deleteAccount(sql, "ann", "ann@example.com");
  assert.deepEqual(await store.listPieces(v.folderOf(id)), []);
  assert.equal((await sql`select * from voice_donations`).length, 0);
  assert.match((await sql`select voice_id from shows where id = ${show}`)[0].voice_id, /^edge:/);
  assert.equal((await sql`select ended_why from donation_agreements`)[0].ended_why, "the account was deleted");
  assert.equal((await sql`select done_at from donation_wipes where donation_id = ${id}`)[0].done_at, null, "the folder is still looked after");
});

test("unfinished recordings go after a week, and voices nobody asked after in two years", async () => {
  const id = await given();
  const draft = await v.sign(sql, "bo", yes);
  await sql`update voice_donations set last_contact_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-729 days'), created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-6 days')`;
  await v.tendDonations(sql, store);
  assert.deepEqual([(await v.donationById(sql, id)).status, (await v.donationById(sql, draft)).status], ["in_use", "recording"]);
  await v.heardFrom(sql, "ann");
  await sql`update voice_donations set created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-8 days')`;
  await v.tendDonations(sql, store);
  assert.deepEqual([(await v.donationById(sql, id)).status, (await v.donationById(sql, draft)).status], ["in_use", "taken_back"]);
  await sql`update voice_donations set last_contact_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-731 days') where id = ${id}`;
  await v.tendDonations(sql, store);
  assert.equal((await v.donationById(sql, id)).status, "taken_back");
});

// ---------- What the security review found ----------

test("nothing a member writes in a show can keep a voice from being taken back", async () => {
  const id = await given();
  const voice = donatedVoice(id);
  const [named, bent, real] = [
    await addShow("bo", { hosts: [{ name: voice, voice: "edge:en-US-GuyNeural" }], voice: "edge:en-US-GuyNeural" }),
    await addShow("bo", { hosts: [{ name: "Al", voice: `${voice}x` }], voice: `${voice}x` }),
    await addShow("bo", { hosts: [{ name: voice, voice }], voice }),
  ];
  assert.equal(await v.takeBack(sql, store, id, { status: "taken_back", why: "x" }), true);
  assert.deepEqual(await store.listPieces(v.folderOf(id)), []);
  const hosts = async (show) => (await sql`select hosts from shows where id = ${show}`)[0].hosts[0];
  assert.deepEqual(await hosts(named), { name: voice, voice: "edge:en-US-GuyNeural" });
  assert.equal((await hosts(bent)).voice, `${voice}x`);
  assert.match((await hosts(real)).voice, /^edge:/);
  assert.equal((await hosts(real)).name, voice);
});

test("when storage is down the voice is still over at once, and the folder is emptied later", async () => {
  const [ann, bo] = [await given("ann"), await given("bo")];
  const broken = { ...store, deletePieces: async (job) => { if (job === v.folderOf(ann)) throw new Error("storage is down"); return store.deletePieces(job); } };
  await assert.rejects(() => v.takeBack(sql, broken, ann, { status: "taken_back", why: "x" }), /storage is down/);
  assert.equal((await v.donationById(sql, ann)).status, "taken_back");
  await sql`update voice_donations set last_contact_at = '2020-01-01T00:00:00.000Z' where id = ${bo}`;
  await assert.rejects(() => v.tendDonations(sql, broken), /storage is down/);
  assert.equal((await v.donationById(sql, bo)).status, "taken_back", "one in trouble doesn't hold up the others");
  assert.deepEqual(await store.listPieces(v.folderOf(bo)), []);
  await v.tendDonations(sql, store);
  assert.deepEqual(await store.listPieces(v.folderOf(ann)), []);
});

test("an episode made ahead in the voice doesn't come out in it", async () => {
  for (const how of ["back", "pause"]) {
    const user = how === "back" ? "ann" : "bo";
    const id = await given(user);
    const show = await addShow("bo", { voice: donatedVoice(id) });
    const used = JSON.stringify({ by: ["pocket"], instead_of: null, donated: [id] });
    const soon = new Date(Date.now() + 3600e3).toISOString();
    for (const status of ["scheduled", "draft", "published"]) {
      await sql`insert into episodes (id, show_id, title, script, status, audio_url, voices, scheduled_for) values (${how + status}, ${show}, 'x', 'x', ${status}, '/a', ${used}, ${status === "scheduled" ? soon : null})`;
    }
    if (how === "back") await v.takeBack(sql, store, id, { status: "taken_back", why: "x" });
    else await v.pause(sql, store, id, "donor");
    const rows = Object.fromEntries((await sql`select id, status, audio_url, voices from episodes where show_id = ${show}`).map((e) => [e.id.slice(how.length), [e.status, e.audio_url, e.voices]]));
    assert.deepEqual(rows, { scheduled: ["draft", null, '{"by":[],"again":true}'], draft: ["draft", null, null], published: ["published", "/a", used] });
  }
  assert.deepEqual(store.gone.sort(), ["backdraft", "backscheduled", "pausedraft", "pausescheduled"]);
  const { PUBLISH_DUE_SQL } = require("../lib/publish-due.ts");
  await sql`update episodes set scheduled_for = '2020-01-0' || (1 + (id glob 'pause*')) || 'T00:00:00.000Z' where id glob '*scheduled'`;
  assert.deepEqual(await sql.query(PUBLISH_DUE_SQL), []);
});

test("an episode that is out can be reported after its voice and donor are gone", async () => {
  const id = await given();
  const show = await addShow("bo", { voice: donatedVoice(id) });
  await sql`insert into episodes (id, show_id, title, script, status, audio_url, voices) values ('old', ${show}, 'Old one', 'x', 'published', '/a', ${JSON.stringify({ by: ["pocket"], donated: [id] })})`;
  await v.takeBackAll(sql, store, "ann", "x");
  await v.report(sql, store, id, { reason: "harmful", episode_id: "old" }, "ann");
  await deleteAccount(sql, "ann", "ann@example.com");
  await v.report(sql, store, id, { reason: "pretending", episode_id: "old" }, null);
  assert.deepEqual((await v.openReports(sql)).map((r) => [r.reason, r.episode, r.credit]).sort(), [["harmful", "Old one", null], ["pretending", "Old one", null]]);
  await v.report(sql, store, id, { reason: "harmful", episode_id: "not an episode" }, "bo");
  assert.equal((await v.openReports(sql)).length, 2);
});

test("one person can't silence every voice, nor one voice again and again", async () => {
  const [a, b] = [await given("ann"), await given("bo")];
  assert.equal(await v.report(sql, store, a, { reason: "mine" }, "boss"), true);
  assert.equal(await v.report(sql, store, b, { reason: "mine" }, "boss"), false, "once a day");
  assert.equal((await v.donationById(sql, b)).status, "in_use");
  await v.closeReports(sql, a, (await v.openReports(sql)).map((r) => r.id));
  await v.resume(sql, a, "neon");
  await sql`update donation_reports set created_at = '2020-01-01T00:00:00.000Z'`;
  assert.equal(await v.report(sql, store, a, { reason: "mine" }, "boss"), false, "NEON already looked at that");
  assert.equal((await v.openReports(sql)).length, 2, "and it is still there to read");
});

test("NEON's stop holds when the donor had paused it, and the other way round", async () => {
  const id = await given();
  const is = async () => (await v.donationById(sql, id)).status;
  await v.pause(sql, store, id, "donor");
  await v.pause(sql, store, id, "neon");
  assert.equal(await v.resume(sql, id, "donor"), true);
  assert.equal(await is(), "paused");
  assert.equal(await v.resume(sql, id, "donor"), false);
  await v.pause(sql, store, id, "donor");
  assert.equal(await v.resume(sql, id, "neon"), true);
  assert.equal(await is(), "paused");
  assert.equal(await v.resume(sql, id, "donor"), true);
  assert.equal(await is(), "in_use");
});

test("a pile of reports on one voice hides no other", async () => {
  const [a, b] = [await given("ann"), await given("bo")];
  for (let i = 0; i < 30; i++) await v.report(sql, store, a, { reason: "other", note: `${i}` }, null);
  await v.report(sql, store, a, { reason: "harmful" }, "boss");
  await v.report(sql, store, b, { reason: "limits" }, null);
  const open = await v.openReports(sql);
  assert.equal(open.length, 11);
  assert.ok(open.some((r) => r.donation_id === b) && open.some((r) => r.user_id && r.reason === "harmful"));
});

test("an account that goes in the middle of a recording leaves nothing behind", async () => {
  await v.takeBackAll(sql, store, "ann", "x");
  const id = await v.sign(sql, "ann", yes);
  await v.saveLine(sql, store, "ann", 0, talk(), hears(sql, "ann"));
  await deleteAccount(sql, "ann", "ann@example.com");
  await v.tendDonations(sql, store);
  assert.deepEqual(await store.listPieces(v.folderOf(id)), []);
  assert.equal((await sql`select ended_why from donation_agreements`)[0].ended_why, "the account was deleted");
});

test("a second press of Make my copy never empties a given voice", async () => {
  const id = await v.sign(sql, "ann", yes);
  for (let n = 0; n < 4; n++) await v.saveLine(sql, store, "ann", n, talk(), hears(sql, "ann"));
  const slow = { ...store, putPiece: async (...args) => { await store.putPiece(...args); await sql`update voice_donations set status = 'in_use'`; } };
  await v.makeCopy(sql, slow, "ann");
  assert.equal((await store.listPieces(v.folderOf(id))).length, 5);
});

test("signing over and over stops for the day", async () => {
  for (let i = 0; i < 5; i++) await v.takeBack(sql, store, await v.sign(sql, "ann", yes), { status: "taken_back", why: "x" });
  await refuses(() => v.sign(sql, "ann", yes), /tomorrow/);
});

test("switched off, a given voice reads nothing, and a voice without its prefix never counts as one", async () => {
  const id = await given();
  await m.takeNext(sql, await machine(), [], true);
  const { who, show } = await episode(id);
  for (const set of ["closing", undefined]) {
    if (set) process.env.VOICE_DONATIONS = set;
    else delete process.env.VOICE_DONATIONS;
    assert.equal((await who()).out, "pocket");
    await sql`delete from app_settings`;
  }
  process.env.VOICE_DONATIONS = "on";
  const bare = await castVoices("r2", { voiceId: `donated-${id}`, hosts: null }, "Hello.", sql, { showId: show });
  assert.equal(bare.donated, undefined);
});

test("storage down at the worst moment: the episode still doesn't come out, and its sound goes later", async () => {
  const id = await given();
  const show = await addShow("bo", { voice: donatedVoice(id) });
  await sql`insert into episodes (id, show_id, title, script, status, audio_url, voices, scheduled_for) values ('soon', ${show}, 'x', 'x', 'scheduled', '/a', ${JSON.stringify({ by: ["pocket"], donated: [id] })}, '2020-01-01T00:00:00.000Z')`;
  const down = async () => { throw new Error("down"); };
  await assert.rejects(() => v.takeBack(sql, { ...store, deletePieces: down, delete: down }, id, { status: "taken_back", why: "x" }));
  assert.deepEqual(await sql.query(require("../lib/publish-due.ts").PUBLISH_DUE_SQL), []);
  assert.deepEqual(store.gone, []);
  await v.tendDonations(sql, store);
  assert.deepEqual(store.gone, ["soon"]);
  assert.equal((await sql`select voices from episodes`)[0].voices, '{"by":[],"again":true}');
});

test("keeping it out of more also counts for what was made ahead", async () => {
  const id = await given();
  const show = await addShow("bo", { voice: donatedVoice(id) });
  await sql`insert into episodes (id, show_id, title, script, status, audio_url, voices) values ('held', ${show}, 'x', 'x', 'draft', '/a', ${JSON.stringify({ by: ["pocket"], donated: [id] })})`;
  await v.addLimits(sql, store, id, ["politics"]);
  assert.deepEqual(store.gone, [], "nothing new");
  await v.addLimits(sql, store, id, ["ads"]);
  assert.deepEqual(store.gone, ["held"]);
});

test("looking at some reports doesn't close the ones that weren't shown", async () => {
  const id = await given();
  const show = await addShow("bo", { voice: donatedVoice(id) });
  for (let i = 0; i < 12; i++) await sql`insert into episodes (id, show_id, title, script, status, voices) values (${`e${i}`}, ${show}, 'x', 'x', 'published', ${JSON.stringify({ by: ["pocket"], donated: [id] })})`;
  for (let i = 0; i < 12; i++) await v.report(sql, store, id, { reason: "mine", episode_id: `e${i}` }, "bo");
  for (let i = 0; i < 12; i++) await v.report(sql, store, id, { reason: "other" }, null);
  await v.report(sql, store, id, { reason: "mine" }, null);
  const shown = await v.openReports(sql);
  assert.deepEqual([shown.length, shown[0].open, shown.filter((r) => r.reason === "mine").length], [10, 16, 6]);
  await v.closeReports(sql, id, shown.map((r) => r.id));
  assert.equal((await v.openReports(sql)).length, 6);
});
