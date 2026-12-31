// Members giving their voice to NEON.
//
// Someone signs first, then reads four fresh lines into the page. NEON's own
// machines copy the voice from that clip (lib/machine-jobs.ts), the donor hears
// the copy and gives it, a person at NEON listens, and members can pick it.
//
// The sound is only ever in the donation's folder in storage. A machine gets the
// clip together with a piece it has to read, and keeps nothing. So taking a
// voice back is: nobody gets work in it any more, and the folder is emptied.
import { bytesToHex } from "@/lib/hex";
import type { Sql } from "@/lib/db";
import type { StorageProvider } from "@/lib/storage";
import { freshLines, readTheLine } from "@/lib/voice-donation-lines";
import { AGREEMENT_VERSION, CLOSED_STATES, LIMITS, REPORT_REASONS, STATES, TURN_DOWN_REASONS, agreementText } from "@/lib/voice-donation-words";
import { LINE_MAX_BYTES, fromWav, joinLines, soundProblem, toWav } from "@/lib/voice-donation-wav";
import { donatedVoice, parseVoicesUsed, standInVoices, voiceName } from "@/lib/voices";

export type DonationStatus = "recording" | "waiting" | "in_use" | "paused" | "turned_down" | "taken_back";
/** `mismatch`: the words weren't these, by the computer's ear. `unchecked`: nothing could listen. */
export interface Line { text: string; state: "" | "ok" | "mismatch" | "unchecked"; tries: number }
export interface Donation {
  id: string;
  user_id: string;
  status: DonationStatus;
  credit: string | null;
  sound: string | null;
  stand_in: "man" | "woman";
  limits: string[];
  lines: Line[];
  copy_piece: string | null;
  paused_by: "donor" | "report" | "neon" | null;
  why: string | null;
  donated_at: string | null;
}

/** What went wrong, in words for the person on the page. */
export class DonationError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
type Store = Pick<StorageProvider, "putPiece" | "getPiece" | "listPieces" | "deletePiece" | "deletePieces">;

/** The folder's name wherever pieces of recordings are kept, and its place in the machines' line. */
export const folderOf = (id: string) => `donation-${id}`;
const CLIP = "clip.wav";
const lineFile = (n: number) => `line-${n}.wav`;
/** What every copy reads for its donor, for the person who checks it and for members.
 * Always the same words: nobody can use this page to have someone else's voice say things. */
export const SAMPLE = "Hello from NEON. This is a computer copy of my voice. I never said these words, but I hope you like how they sound. Now go and make a show.";
/** The computer that listens can be wrong too: after this many tries a person decides. */
const TRIES = 3;
const FINAL = ["turned_down", "taken_back"];
const ID = /^[0-9a-f]{32}$/;
/** A recording nobody finished, and a donor nobody heard from (the words they signed say so). */
const DRAFT_DAYS = 7;
const SILENT_DAYS = 730;
const MAX_TRIES_IN_LINE = 3;

const read = (row: Record<string, unknown>): Donation => ({
  ...(row as unknown as Donation),
  limits: JSON.parse(String(row.limits)) as string[],
  lines: JSON.parse(String(row.lines)) as Line[],
});
const limitsIn = (raw: unknown): string[] => LIMITS.map((l) => l.id as string).filter((id) => Array.isArray(raw) && raw.includes(id));
const text = (raw: unknown, max: number): string => (typeof raw === "string" ? raw.normalize("NFC").replace(/[\p{C}<>]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

export async function donationById(db: Sql, id: string): Promise<Donation | null> {
  if (!ID.test(id)) return null;
  const [row] = await db`select * from voice_donations where id = ${id}`;
  return row ? read(row) : null;
}

/** This person's voice, or the last one that ended. */
export async function donationOfUser(db: Sql, userId: string): Promise<Donation | null> {
  const [row] = await db`
    select * from voice_donations where user_id = ${userId}
    order by status in ('turned_down', 'taken_back'), created_at desc limit 1
  `;
  return row ? read(row) : null;
}

/** The donor was here. The two years start again. */
export const heardFrom = (db: Sql, userId: string) => db`
  update voice_donations set last_contact_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  where user_id = ${userId} and status not in ('turned_down', 'taken_back') and last_contact_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')
`;

// ---------- Giving a voice ----------

/** The yes comes before the microphone. What was on the page is kept word for word. */
export async function sign(db: Sql, userId: string, body: { name?: unknown; state?: unknown; limits?: unknown; about_me?: unknown; agree?: unknown; version?: unknown }): Promise<string> {
  if (body.version !== AGREEMENT_VERSION) throw new DonationError("The words on this page have changed since you opened it. Please open it again and read them.", 409);
  if (body.about_me !== true || body.agree !== true) throw new DonationError("Tick both boxes to go on.");
  const state = String(body.state ?? "");
  if (!STATES.includes(state)) throw new DonationError("Choose the state you live in.");
  if (CLOSED_STATES[state]) throw new DonationError(CLOSED_STATES[state], 403);
  const name = text(body.name, 120);
  if (!/\p{L}{2,}.*\s.*\p{L}/u.test(name)) throw new DonationError("Type your first and last name to sign.");
  const limits = limitsIn(body.limits);
  const id = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const lines: Line[] = freshLines().map((t) => ({ text: t, state: "", tries: 0 }));
  const [made] = await db.transaction((tx) => [
    tx`
      insert into voice_donations (id, user_id, limits, lines) values (${id}, ${userId}, ${JSON.stringify(limits)}, ${JSON.stringify(lines)})
      on conflict do nothing returning id
    `,
    tx`
      insert into donation_agreements (donation_id, user_id, signed_name, state, version, wording)
      select ${id}, ${userId}, ${name}, ${state}, ${AGREEMENT_VERSION}, ${agreementText(limits)}
      where exists (select 1 from voice_donations where id = ${id})
    `,
  ]);
  if (!made.length) throw new DonationError("You already have a voice here. Take that one back first to start over.", 409);
  return id;
}

/** Turns sound into words, or null when nothing can listen right now. */
export type Listen = (wav: Uint8Array) => Promise<string | null>;

/** Keeps one line, if it sounds right and has the right words. */
export async function saveLine(db: Sql, store: Store, userId: string, n: number, sent: Uint8Array | null, listen: Listen): Promise<Line> {
  const donation = await donationOfUser(db, userId);
  if (donation?.status !== "recording" || !donation.lines[n]) throw new DonationError("There's nothing to record right now. Open the page again.", 409);
  const samples = sent && sent.length <= LINE_MAX_BYTES ? fromWav(sent) : null;
  if (!samples) throw new DonationError("That recording didn't come through. Read just this line, then press Stop.", 422);
  const problem = soundProblem(samples);
  if (problem) throw new DonationError(problem, 422);
  const wav = toWav(samples);
  const heard = await listen(wav);
  const line = donation.lines[n];
  const state = heard === null ? "unchecked" : readTheLine(line.text, heard) ? "ok" : "mismatch";
  const tries = line.tries + 1;
  if (state === "mismatch" && tries < TRIES) {
    await setLine(db, donation.id, n, { ...line, tries, state: "" });
    throw new DonationError("We heard something a little different from the line. Read it once more, word for word.", 422);
  }
  const kept: Line = { ...line, state, tries };
  await store.putPiece(folderOf(donation.id), lineFile(n), wav);
  // Taken back while it was being saved: gone again.
  if (!(await setLine(db, donation.id, n, kept))) {
    await store.deletePiece(folderOf(donation.id), lineFile(n));
    throw new DonationError("There's nothing to record right now. Open the page again.", 409);
  }
  return kept;
}

async function setLine(db: Sql, id: string, n: number, line: Line): Promise<boolean> {
  // A new take makes an earlier copy out of date.
  const rows = await db`
    update voice_donations set lines = json_replace(lines, ${`$[${n}]`}, json(${JSON.stringify(line)})), copy_piece = null
    where id = ${id} and status = 'recording' returning id
  `;
  return rows.length > 0;
}

/** Puts the lines together and asks a machine to read the sample in this voice. */
export async function makeCopy(db: Sql, store: Store, userId: string): Promise<void> {
  const donation = await donationOfUser(db, userId);
  if (donation?.status !== "recording" || donation.lines.some((l) => !l.state)) throw new DonationError("Read all four lines first.", 409);
  const folder = folderOf(donation.id);
  const lines = await Promise.all(donation.lines.map((_, n) => store.getPiece(folder, lineFile(n))));
  const sound = lines.map((l) => (l ? fromWav(l) : null));
  if (sound.some((s) => !s)) throw new DonationError("One of your lines went missing. Read them once more.", 409);
  await store.putPiece(folder, CLIP, toWav(joinLines(sound as Int16Array[])));
  const piece = `copy-${bytesToHex(crypto.getRandomValues(new Uint8Array(8)))}`;
  const [mine] = await db.transaction((tx) => [
    tx`update voice_donations set copy_piece = ${piece} where id = ${donation.id} and status = 'recording' returning id`,
    tx`delete from machine_jobs where recording = ${folder}`,
    tx`
      insert into machine_jobs (recording, piece, position, episode_id, voice, text, resume)
      select ${folder}, ${piece}, 0, ${donation.id}, ${voiceName(donatedVoice(donation.id))}, ${SAMPLE}, '{}'
      where exists (select 1 from voice_donations where id = ${donation.id} and status = 'recording')
    `,
  ]);
  if (!mine.length) await store.deletePieces(folder);
  else for (const f of await store.listPieces(folder)) if (f.name.startsWith("copy-") && !f.name.startsWith(piece)) await store.deletePiece(folder, f.name);
}

/** `none`: not asked for yet. `off`: no machine that can do it is on. */
export type CopyState = "none" | "off" | "waiting" | "ready" | "failed";

export async function copyState(db: Sql, donation: Donation): Promise<CopyState> {
  if (!donation.copy_piece) return "none";
  if (donation.status !== "recording") return "ready";
  const [job] = (await db`
    select j.state, j.tries, exists (
      select 1 from machines m where m.enabled = 1 and m.copies = 1 and m.last_seen_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-3 minutes')
    ) as machine_on
    from machine_jobs j where j.recording = ${folderOf(donation.id)} and j.piece = ${donation.copy_piece}
  `) as { state: string; tries: number; machine_on: number }[];
  if (!job) return "failed";
  if (job.state === "done") return "ready";
  if (job.state === "waiting" && job.tries >= MAX_TRIES_IN_LINE) return "failed";
  return job.machine_on || job.state !== "waiting" ? "waiting" : "off";
}

/** The donor heard the copy and gives it. A person listens next. `withoutCopy`:
 * the test copy of the website, where there may be no machine to make one. */
export async function give(db: Sql, userId: string, body: { credit?: unknown; sound?: unknown; stand_in?: unknown }, withoutCopy = false): Promise<void> {
  const donation = await donationOfUser(db, userId);
  const copy = donation && (await copyState(db, donation));
  if (donation?.status !== "recording" || !(copy === "ready" || (withoutCopy && copy === "off"))) throw new DonationError("Listen to your copy first.", 409);
  const credit = text(body.credit, 40);
  if (credit.length < 2) throw new DonationError("Type the name people will see. A first name is enough.");
  if (/https?:|www\.|@/i.test(credit)) throw new DonationError("Leave links and addresses out of the name.");
  const [signed] = (await db`select signed_name from donation_agreements where donation_id = ${donation.id}`) as { signed_name: string }[];
  if (signed && credit.toLowerCase() === signed.signed_name.toLowerCase()) throw new DonationError("That's your full name. Use just your first name, or make one up.");
  const rows = await db`
    update voice_donations set status = 'waiting', credit = ${credit}, sound = ${text(body.sound, 60) || null},
      stand_in = ${body.stand_in === "man" ? "man" : "woman"}, donated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where id = ${donation.id} and status = 'recording' and copy_piece = ${donation.copy_piece} returning id
  `;
  if (!rows.length) throw new DonationError("Something changed. Open the page again.", 409);
  await db`delete from machine_jobs where recording = ${folderOf(donation.id)}`;
}

// ---------- After it was given ----------

/** The donor pauses it, or a report or NEON does. Shows keep it picked, and a stand-in reads. */
export async function pause(db: Sql, id: string, by: "donor" | "report" | "neon"): Promise<boolean> {
  const [rows] = await db.transaction((tx) => [
    tx`update voice_donations set status = 'paused', paused_by = ${by} where id = ${id} and status = 'in_use' returning id`,
    letGo(tx, id),
  ]);
  return rows.length > 0;
}

/** Only who paused it can start it again: the donor, or NEON after a report. */
export async function resume(db: Sql, id: string, by: "donor" | "neon"): Promise<boolean> {
  return (await db`
    update voice_donations set status = 'in_use', paused_by = null
    where id = ${id} and status = 'paused' and (paused_by = 'donor') = ${by === "donor"} returning id
  `).length > 0;
}

/** Keeps it out of more. Never of less: for that they have to sign again. */
export async function addLimits(db: Sql, id: string, raw: unknown): Promise<string[]> {
  const donation = await donationById(db, id);
  const limits = limitsIn([...(donation?.limits ?? []), ...limitsIn(raw)]);
  await db`update voice_donations set limits = ${JSON.stringify(limits)} where id = ${id} and status not in ('turned_down', 'taken_back')`;
  return limits;
}

type Tx = Parameters<Parameters<Sql["transaction"]>[0]>[0];
/** Work in this voice that a machine has or waits for goes to nobody any more:
 * the recording is sent on and a stand-in reads all of it (machinesOut). */
const letGo = (tx: Tx, id: string) => tx`
  update machine_jobs set state = 'waiting', tries = ${MAX_TRIES_IN_LINE}, machine_id = null, claim = null, taken_until = null
  where voice = ${voiceName(donatedVoice(id))} and state <> 'done'
    and exists (select 1 from voice_donations where id = ${id} and status not in ('recording', 'in_use'))
`;

/**
 * The end of a donation: by the donor, by NEON turning it down, or by the clock.
 * From this moment no machine gets the clip and no new episode uses the voice;
 * shows that had it get a similar one. Then the sound is deleted.
 */
export async function takeBack(db: Sql, store: Store, id: string, how: { status: "taken_back" | "turned_down"; why: string }): Promise<boolean> {
  const donation = await donationById(db, id);
  if (!donation || FINAL.includes(donation.status)) return false;
  const voice = donatedVoice(id);
  const shows = (await db`select id, voice_id, hosts from shows where voice_id = ${voice} or instr(hosts, ${voice}) > 0`) as { id: string; voice_id: string | null; hosts: { name: string; voice: string }[] | null }[];
  const swaps = shows.map((s) => ({ id: s.id, to: standInVoices([s.voice_id, ...(s.hosts ?? []).map((h) => h.voice)], "pocket", new Map([[id, donation.stand_in]])).get(voice) as string }));
  const [ended] = await db.transaction((tx) => [
    tx`
      update voice_donations set status = ${how.status}, why = ${how.why}, copy_piece = null, paused_by = null, sound = null, lines = '[]',
        ended_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = ${id} and status not in ('turned_down', 'taken_back') returning id
    `,
    tx`update donation_agreements set ended_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), ended_why = ${how.why} where donation_id = ${id} and ended_at is null`,
    tx`delete from machine_jobs where recording = ${folderOf(id)}`,
    letGo(tx, id),
    ...swaps.map((s) => tx`
      update shows set voice_id = case when voice_id = ${voice} then ${s.to} else voice_id end, hosts = replace(hosts, ${voice}, ${s.to}) where id = ${s.id}
    `),
    tx`
      insert into donation_wipes (donation_id) values (${id})
      on conflict (donation_id) do update set asked_at = excluded.asked_at, done_at = null
    `,
  ]);
  await wipe(db, store, id);
  return ended.length > 0;
}

/** Everything of a person who deletes their account. Their agreement stays. */
export async function takeBackAll(db: Sql, store: Store, userId: string, why: string): Promise<void> {
  const rows = (await db`select id from voice_donations where user_id = ${userId} and status not in ('turned_down', 'taken_back')`) as { id: string }[];
  for (const { id } of rows) await takeBack(db, store, id, { status: "taken_back", why });
}

/** Empties a donation's folder. Finished once it was found empty ten minutes or
 * more after it was asked for: until then something could still have been on its way in. */
async function wipe(db: Sql, store: Store, id: string): Promise<void> {
  await store.deletePieces(folderOf(id));
  const empty = (await store.listPieces(folderOf(id))).length === 0;
  await db`
    update donation_wipes set tried_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
      done_at = case when ${empty} and asked_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') then strftime('%Y-%m-%dT%H:%M:%fZ','now') end
    where donation_id = ${id}
  `;
}

/** Every hour: unfinished recordings, donors nobody heard from, and sound that still has to go. */
export async function tendDonations(db: Sql, store: Store): Promise<void> {
  const old = (await db`
    select id, status from voice_donations
    where (status = 'recording' and created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now',${`-${DRAFT_DAYS} days`}))
      or (status in ('waiting', 'in_use', 'paused') and last_contact_at < strftime('%Y-%m-%dT%H:%M:%fZ','now',${`-${SILENT_DAYS} days`}))
    limit 50
  `) as { id: string; status: string }[];
  for (const { id, status } of old) await takeBack(db, store, id, { status: "taken_back", why: status === "recording" ? "never finished" : "not heard from for 2 years" });
  const open = (await db`select donation_id from donation_wipes where done_at is null order by coalesce(tried_at, '') limit 50`) as { donation_id: string }[];
  for (const { donation_id } of open) await wipe(db, store, donation_id);
}

// ---------- What there is to hear ----------

export type Sound = "recording" | "copy";

/** The clip, or the copy reading the sample. On a test copy without a machine
 * there is only the recording, and the page says so. */
export async function soundOf(store: Store, donation: Donation, which: Sound): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (FINAL.includes(donation.status)) return null;
  const folder = folderOf(donation.id);
  if (which === "copy") {
    const file = donation.copy_piece && (await store.listPieces(folder)).find((f) => f.name.startsWith(`${donation.copy_piece}_`));
    const bytes = file && (await store.getPiece(folder, file.name));
    return bytes ? { bytes, type: "audio/mpeg" } : null;
  }
  const bytes = await store.getPiece(folder, CLIP);
  return bytes && { bytes, type: "audio/wav" };
}

/** The clip a machine copies the voice from, only while it holds a piece in that voice. */
export async function clipForMachine(db: Sql, store: Store, machineId: string, pieceId: string, claim: string): Promise<Uint8Array | null> {
  const [row] = (await db`
    select d.id from machine_jobs j join machines m on m.id = j.machine_id join voice_donations d on j.voice = 'donated-' || d.id
    where j.id = ${pieceId} and j.machine_id = ${machineId} and j.claim = ${claim} and j.state = 'taken' and m.enabled = 1 and m.copies = 1
      and (d.status = 'in_use' or (d.status = 'recording' and j.recording = 'donation-' || d.id))
  `) as { id: string }[];
  return row ? store.getPiece(folderOf(row.id), CLIP) : null;
}

// ---------- Members and their shows ----------

export interface LibraryVoice { id: string; credit: string; sound: string | null; limits: string[] }

export async function library(db: Sql): Promise<LibraryVoice[]> {
  const rows = await db`select id, credit, sound, limits from voice_donations where status = 'in_use' order by reviewed_at desc limit 200`;
  return rows.map((r) => ({ id: r.id, credit: r.credit, sound: r.sound, limits: JSON.parse(r.limits) as string[] }));
}

/** Gives a show's host this voice. `host`: which one, from 0. */
export async function useVoice(db: Sql, id: string, showId: string, host: number): Promise<void> {
  const [show] = (await db`select voice_id, hosts from shows where id = ${showId}`) as { voice_id: string | null; hosts: { name: string; voice: string }[] | null }[];
  if (!show) throw new DonationError("That show isn't there any more.", 404);
  const voice = donatedVoice(id);
  const hosts = show.hosts?.length ? show.hosts.map((h, i) => (i === host ? { ...h, voice } : h)) : null;
  if (hosts && !hosts[host]) throw new DonationError("Choose one of the show's hosts.");
  if (show.hosts?.some((h, i) => i !== host && h.voice === voice)) throw new DonationError("Another host of this show already has that voice.");
  const rows = await db`
    update shows set voice_id = ${host === 0 || !hosts ? voice : show.voice_id}, hosts = ${JSON.stringify(hosts ?? [])}
    where id = ${showId} and json(hosts) is ${JSON.stringify(show.hosts ?? [])}
      and exists (select 1 from voice_donations where id = ${id} and status = 'in_use') returning id
  `;
  if (!rows.length) throw new DonationError("That voice can't be picked right now.", 409);
}

export interface Use { show_id: string; title: string; about: string | null; episodes: number; now: boolean; newest: string | null }

/** The shows this voice is or was on. */
export async function usesOf(db: Sql, id: string): Promise<Use[]> {
  const voice = donatedVoice(id);
  return (await db`
    select s.id as show_id, s.title, s.description as about,
      (select count(*) from episodes e where e.show_id = s.id and e.status = 'published' and instr(coalesce(e.voices, ''), ${id}) > 0) as episodes,
      (select e.id from episodes e where e.show_id = s.id and e.status = 'published' and instr(coalesce(e.voices, ''), ${id}) > 0 order by e.published_at desc limit 1) as newest,
      (s.voice_id = ${voice} or instr(coalesce(s.hosts, ''), ${voice}) > 0) as now
    from shows s
    where s.voice_id = ${voice} or instr(coalesce(s.hosts, ''), ${voice}) > 0
      or exists (select 1 from episodes e where e.show_id = s.id and e.status = 'published' and instr(coalesce(e.voices, ''), ${id}) > 0)
    order by episodes desc, s.title limit 100
  `).map((r) => ({ ...r, now: Boolean(r.now) }) as unknown as Use);
}

/** Who gave the voices in an episode. The name is only there while the voice is:
 * taking it back takes the name off every episode too. */
export async function creditsFor(db: Sql, voicesUsed: unknown): Promise<{ id: string; credit: string | null }[]> {
  const ids = (parseVoicesUsed(voicesUsed)?.donated ?? []).filter((id) => ID.test(id));
  if (!ids.length) return [];
  const rows = (await db`
    select id, credit from voice_donations where id in (select value from json_each(${JSON.stringify(ids)})) and status in ('in_use', 'paused')
  `) as { id: string; credit: string }[];
  return ids.map((id) => ({ id, credit: rows.find((r) => r.id === id)?.credit ?? null }));
}

// ---------- Checking and reports ----------

export async function toCheck(db: Sql): Promise<Donation[]> {
  return (await db`select * from voice_donations where status = 'waiting' order by donated_at limit 50`).map(read);
}

/** A person at NEON listened. */
export async function letIn(db: Sql, id: string): Promise<boolean> {
  return (await db`
    update voice_donations set status = 'in_use', reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${id} and status = 'waiting' returning id
  `).length > 0;
}

export async function turnDown(db: Sql, store: Store, id: string, reason: unknown): Promise<boolean> {
  const why = TURN_DOWN_REASONS.find((r) => r.id === reason);
  if (!why) throw new DonationError("Choose why.");
  return takeBack(db, store, id, { status: "turned_down", why: why.toDonor });
}

/**
 * Someone reports a donated voice. "This is my voice" from a signed-in person
 * stops it until NEON has looked; anything else waits for NEON, so that one
 * angry visitor can't silence every voice. True when it was stopped.
 */
export async function report(db: Sql, id: string, body: { reason?: unknown; note?: unknown; episode_id?: unknown }, userId: string | null): Promise<boolean> {
  const reason = REPORT_REASONS.find((r) => r.id === body.reason)?.id;
  if (!reason) throw new DonationError("Choose what's wrong.");
  const donation = await donationById(db, id);
  // Same answer for a voice that is gone: the report is about nothing any more.
  if (!donation || !["in_use", "paused"].includes(donation.status)) return false;
  const episode = typeof body.episode_id === "string" && /^[0-9a-f-]{36}$/i.test(body.episode_id) ? body.episode_id : null;
  await db`
    insert into donation_reports (donation_id, episode_id, reason, note, user_id)
    select ${id}, ${episode}, ${reason}, ${text(body.note, 500) || null}, ${userId}
    -- However often it is pressed, there is only so much to read.
    where (select count(*) from donation_reports where donation_id = ${id} and done_at is null) < 50
  `;
  return reason === "mine" && Boolean(userId) && userId !== donation.user_id && pause(db, id, "report");
}

export interface Report { id: string; donation_id: string; credit: string | null; status: string; reason: string; note: string | null; episode_id: string | null; episode: string | null; created_at: string }

export async function openReports(db: Sql): Promise<Report[]> {
  return (await db`
    select r.id, r.donation_id, d.credit, d.status, r.reason, r.note, r.episode_id, e.title as episode, r.created_at
    from donation_reports r join voice_donations d on d.id = r.donation_id left join episodes e on e.id = r.episode_id
    where r.done_at is null and d.status in ('in_use', 'paused') order by r.created_at limit 100
  `) as Report[];
}

/** NEON looked at every open report on a voice. */
export const closeReports = (db: Sql, id: string) => db`
  update donation_reports set done_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where donation_id = ${id} and done_at is null
`;
