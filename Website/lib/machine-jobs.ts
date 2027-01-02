// The line of voice work for NEON's own machines.
//
// The website never reaches into anyone's house. It puts the pieces of a
// recording in a line, each machine asks for the next one, reads it aloud and
// sends the audio back. A machine that goes quiet loses its piece to the next
// one that asks. When the machines can't do it in time, Microsoft's free voices
// read the whole episode instead (lib/voice-stand-in.ts).
//
// What a machine gets is a member's words, so it only ever gets them to read:
// a voice, a text, and nothing else about the show or the person.
import { bytesToHex } from "@/lib/hex";
import { tokenHash } from "@/lib/api-tokens";
import type { sql as SiteSql } from "@/lib/db";
import type { Job } from "@/lib/jobs";
import { getMembershipConfig } from "@/lib/membership";
import { frameLength, stripMp3Metadata } from "@/lib/mp3";
import { getStorage } from "@/lib/storage";
import { POCKET_SAMPLE, POCKET_VOICES, voiceName } from "@/lib/voices";

type Db = typeof SiteSql;

/** A machine that hasn't asked for this long is off. It asks every 15 seconds. */
const SEEN_MINUTES = 3;
/** How long a machine may keep one piece. About a minute of speech. */
const TAKEN_MINUTES = 5;
/** A piece that failed this often won't work the next time either. */
const MAX_TRIES = 3;
/** Nothing finished anywhere for this long: the machines are stuck. */
const STUCK_MINUTES = 15;
/** However busy they are, nobody waits longer than this for their episode. */
const LONGEST_WAIT_MINUTES = 120;
/** A show with a set time is read by the stand-in this long before it. */
const SLOT_MINUTES = 15;
/** The last piece came in but nobody carried on. Its message may be behind
 * another recording for a while. */
const FORGOTTEN_MINUTES = 10;
/** A machine that dropped a piece gets nothing for this long, so one in trouble
 * (or in the wrong hands) can't use up everyone's tries. */
const REST_MINUTES = 1;

/** About a minute of speech is 1 MB. */
export const PIECE_MAX_BYTES = 4 * 1024 * 1024;

const ago = (minutes: number) => `-${minutes} minutes`;

// ---------- The machines ----------

const KEY = /^Bearer (neonm_[0-9a-f]{64})$/;

export interface Machine { id: string; name: string; helps_after: number }
/** A voice someone gave NEON (lib/voice-donation.ts): no machine has it, the ones
 * that can copy a voice get its clip with each piece. */
const DONATED = "donated-*";
const isDonated = (name: string) => /^donated-/i.test(name);
export interface MachineRow extends Machine { enabled: boolean; voices: string[]; last_seen_at: string | null; last_done_at: string | null; working: boolean }

/** What a key is for: reading voices aloud, or handing things in for NEON Live
 * (lib/station-desk.ts). A key never opens the other door. */
export type MachineWork = "voices" | "station";

/** The machine a request comes from, or null. Switching one off closes its key at once. */
export async function machineFor(db: Db, authorization: string | null, work: MachineWork = "voices"): Promise<Machine | null> {
  const key = KEY.exec(authorization ?? "")?.[1];
  if (!key) return null;
  const [machine] = (await db`select id, name, helps_after from machines where key_hash = ${await tokenHash(key)} and enabled = 1 and work = ${work}`) as Machine[];
  return machine ?? null;
}

export async function listMachines(db: Db): Promise<MachineRow[]> {
  const rows = (await db`
    select m.id, m.name, m.helps_after, m.enabled, m.voices, m.last_seen_at, m.last_done_at,
      exists (select 1 from machine_jobs j where j.machine_id = m.id and j.state in ('taken', 'saving') and j.taken_until > strftime('%Y-%m-%dT%H:%M:%fZ','now')) as working
    from machines m where m.work = 'voices' order by m.helps_after, m.created_at
  `) as (Omit<MachineRow, "voices" | "enabled" | "working"> & { voices: string; enabled: unknown; working: unknown })[];
  return rows.map((r) => ({ ...r, enabled: Boolean(r.enabled), working: Boolean(r.working), voices: JSON.parse(r.voices) as string[] }));
}

export const machineNameOk = (name: unknown): name is string => typeof name === "string" && /^[\w][\w .-]{0,39}$/.test(name);
export const helpsAfterOk = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 3600;

/** The bots that hand things in for NEON Live. */
export async function stationBots(db: Db): Promise<{ id: string; name: string; enabled: boolean }[]> {
  return (await db`select id, name, enabled from machines where work = 'station' order by created_at desc limit 20`) as { id: string; name: string; enabled: boolean }[];
}

/** Adds a machine. The key is only ever in this answer. */
export async function addMachine(db: Db, name: string, helpsAfter: number, work: MachineWork = "voices"): Promise<{ id: string; key: string }> {
  const key = `neonm_${bytesToHex(crypto.getRandomValues(new Uint8Array(32)))}`;
  const [row] = (await db`
    insert into machines (name, key_hash, helps_after, work) values (${name}, ${await tokenHash(key)}, ${helpsAfter}, ${work}) returning id
  `) as { id: string }[];
  return { id: row.id, key };
}

/**
 * Switches a machine on or off, or changes when it helps. Off: the piece it has
 * goes back in line, and episodes it already read a part of are read by the
 * stand-in, because it may be off for being in the wrong hands.
 */
export async function changeMachine(db: Db, id: string, change: { enabled?: boolean; helpsAfter?: number }): Promise<boolean> {
  const off = change.enabled === false ? id : null;
  // Together: a machine is never off with its work still trusted.
  const [rows] = await db.transaction((tx) => [
    tx`
      update machines set enabled = coalesce(${change.enabled ?? null}, enabled), helps_after = coalesce(${change.helpsAfter ?? null}, helps_after)
      where id = ${id} returning id
    `,
    tx`
      update machine_jobs set tries = case when state = 'taken' then tries else ${MAX_TRIES} end,
        state = 'waiting', machine_id = null, claim = null, taken_until = null
      where machine_id = ${off}
    `,
    // Another machine reads its samples again.
    tx`delete from app_settings where key glob 'voice_sample:*' and value = ${off}`,
  ]);
  return rows.length > 0;
}

// ---------- What a machine does ----------

export interface Work { id: string; claim: string; voice: string; text: string }

/** The voices a machine says it has. Anything that doesn't look like a name is dropped. */
export const voicesIn = (body: unknown): string[] => {
  const voices = (body as { voices?: unknown } | null)?.voices;
  return Array.isArray(voices) ? [...new Set(voices.filter((v): v is string => typeof v === "string" && /^[\w-]{1,60}$/.test(v) && !isDonated(v)))].slice(0, 500) : [];
};

/** The next piece for this machine, or null. It works on one at a time, so
 * asking again means it has dropped the one it had. */
export async function takeNext(db: Db, machine: Machine, voices: string[], copies = false): Promise<Work | null> {
  const claim = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const list = JSON.stringify(voices);
  const [, , , rows] = await db.transaction((tx) => [
    tx`update machines set last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), voices = ${list}, copies = ${copies} where id = ${machine.id}`,
    tx`
      update machines set resting_until = strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`+${REST_MINUTES} minutes`})
      where id = ${machine.id} and exists (select 1 from machine_jobs where machine_id = ${machine.id} and state = 'taken')
    `,
    tx`update machine_jobs set state = 'waiting', machine_id = null, claim = null, taken_until = null where machine_id = ${machine.id} and state = 'taken'`,
    // One statement: two machines asking at once never get the same piece.
    // Work for a recording that was cancelled or failed isn't handed out.
    tx`
      update machine_jobs set state = 'taken', machine_id = ${machine.id}, claim = ${claim}, tries = tries + 1,
        taken_until = strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`+${TAKEN_MINUTES} minutes`})
      where id = (
        select j.id from machine_jobs j
        where (j.state = 'waiting' or (j.state in ('taken', 'saving') and j.taken_until < strftime('%Y-%m-%dT%H:%M:%fZ','now')))
          and j.tries < ${MAX_TRIES}
          and j.created_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`-${machine.helps_after} seconds`})
          and (j.voice in (select value from json_each(${list}))
            -- A donated voice only while it is given, or to its donor's own ear.
            or (${copies} and j.voice glob ${DONATED} and exists (select 1 from voice_donations d where j.voice = 'donated-' || d.id
              and (d.status = 'in_use' or (d.status = 'recording' and j.recording = 'donation-' || d.id)))))
          and case when j.recording glob 'donation-*' or j.recording glob 'sample-*' then 1
            when j.recording glob 'narrate-*'
            then exists (select 1 from app_settings a where a.key = 'narrate_job:' || j.episode_id and a.value = 'running')
            else exists (select 1 from runs r where r.id = j.recording and r.status = 'running') end
        order by j.created_at, j.recording, j.position limit 1
      )
      -- Asked again here: it may have been switched off since the request began.
      and exists (select 1 from machines m where m.id = ${machine.id} and m.enabled = 1 and coalesce(m.resting_until, '') <= strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      returning id, claim, voice, text
    `,
  ]);
  return (rows[0] as Work | undefined) ?? null;
}

/** The words of the piece this machine is holding, if the claim is right. */
export async function heldBy(db: Db, machine: Machine, jobId: string, claim: string): Promise<{ text: string } | null> {
  const [row] = (await db`
    select text from machine_jobs where id = ${jobId} and machine_id = ${machine.id} and claim = ${claim} and state = 'taken'
  `) as { text: string }[];
  return row ?? null;
}

/** Right before the audio is saved: the claim is used up, so only one request
 * ever saves a piece, and none does for a machine that lost it or was switched
 * off while it was sending. If saving fails, the piece goes back in line. */
export async function startSaving(db: Db, machine: Machine, jobId: string, claim: string): Promise<{ recording: string; piece: string } | null> {
  const [row] = (await db`
    update machine_jobs set state = 'saving', claim = null, taken_until = strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`+${TAKEN_MINUTES} minutes`})
    where id = ${jobId} and machine_id = ${machine.id} and claim = ${claim} and state = 'taken'
      and exists (select 1 from machines m where m.id = ${machine.id} and m.enabled = 1)
    returning recording, piece
  `) as { recording: string; piece: string }[];
  return row ?? null;
}

/** 44.1 kHz, mono, 128 kbit/s mp3 frames: what every other piece is made of. */
const isOurFrame = (b: Uint8Array, i: number) => (b[i + 1] & 0xfe) === 0xfa && (b[i + 2] & 0xfc) === 0x90 && b[i + 3] >> 6 === 3;

/**
 * The audio of one piece, checked: only frames in the format all pieces share,
 * nothing before, between or after them, and about as long as the words take.
 * Null when it isn't.
 */
export function pieceAudio(sent: Uint8Array, text: string): { audio: Uint8Array; ms: number } | null {
  const audio = stripMp3Metadata(sent);
  // A second length header would tell players the wrong length.
  if (/Xing|Info|VBRI/.test(Buffer.from(audio.subarray(0, 64)).toString("latin1"))) return null;
  let frames = 0;
  let i = 0;
  while (i < audio.length) {
    const length = frameLength(audio, i);
    if (!length || !isOurFrame(audio, i) || i + length > audio.length) return null;
    i += length;
    frames++;
  }
  const seconds = (frames * 1152) / 44100;
  // People say 10 to 20 letters a second. Well outside that, it isn't these words.
  if (seconds < text.length / 60 || seconds > text.length / 6 + 10) return null;
  return frames ? { audio: new Uint8Array(audio), ms: Math.round(seconds * 1000) } : null;
}

/** A piece is saved. The job that carries on with the recording, when this was
 * the last thing it waited for. */
export async function handedIn(db: Db, machine: Machine, jobId: string): Promise<{ resume: Job | null } | null> {
  const [done, , last] = await db.transaction((tx) => [
    // The words aren't needed any more.
    tx`
      update machine_jobs set state = 'done', text = '', done_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = ${jobId} and machine_id = ${machine.id} and state = 'saving' returning id
    `,
    tx`update machines set last_done_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${machine.id}`,
    tx`
      select j.resume from machine_jobs j
      where j.id = ${jobId} and j.parked = 1
        and not exists (select 1 from machine_jobs o where o.recording = j.recording and o.state <> 'done')
    `,
  ]);
  if (!done.length) return null;
  return { resume: last[0] ? (JSON.parse(String(last[0].resume)) as Job) : null };
}

// ---------- The sample of each voice ----------

const sampleKey = (voice: string) => `voice_sample:${voice}`;
const sampleFile = (voice: string) => `voice-samples/${voice}.mp3`;

/** Nothing in line: puts one of NEON's voices that has no sample yet in it. */
export async function lineUpSample(db: Db, voices: string[]): Promise<boolean> {
  const ours = POCKET_VOICES.map((v) => voiceName(v.id)).filter((v) => voices.includes(v));
  const rows = (await db`
    insert into machine_jobs (recording, piece, position, episode_id, voice, text, resume)
    select 'sample-' || v.value, 'sample', 0, '', v.value, ${POCKET_SAMPLE}, '{}' from json_each(${JSON.stringify(ours)}) v
    where not exists (select 1 from app_settings a where a.key = 'voice_sample:' || v.value)
      and not exists (select 1 from machine_jobs j where j.recording = 'sample-' || v.value)
    limit 1
    returning id
  `) as unknown[];
  return rows.length > 0;
}

export async function keepSample(db: Db, machine: Machine, jobId: string, recording: string, audio: Uint8Array): Promise<boolean> {
  const voice = recording.slice("sample-".length);
  if (!(await handedIn(db, machine, jobId))) return false;
  await getStorage().put(sampleFile(voice), Buffer.from(audio), "audio/mpeg");
  await db`
    insert into app_settings (key, value, updated_at)
    select ${sampleKey(voice)}, m.id, strftime('%Y-%m-%dT%H:%M:%fZ','now') from machines m where m.id = ${machine.id} and m.enabled = 1
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
  `;
  await leaveLine(db, recording);
  return true;
}

/** The sample of one of NEON's voices, or null when there is none yet. */
export async function voiceSample(db: Db, voiceId: string): Promise<{ bytes: Buffer; contentType: string } | null> {
  const voice = voiceName(voiceId);
  const made = (await db`select key from app_settings where key = ${sampleKey(voice)}`) as unknown[];
  return made.length ? getStorage().get(sampleFile(voice)) : null;
}

// ---------- What a recording does ----------

/** Puts pieces in line, all at once. Ones already there keep their place. */
export async function lineUp(db: Db, recording: string, episodeId: string, resume: Job, pieces: { id: string; position: number; line: { text: string; voice: string | null } }[]): Promise<void> {
  await db.transaction((tx) => pieces.map((p) => tx`
    insert into machine_jobs (recording, piece, position, episode_id, voice, text, resume)
    values (${recording}, ${p.id}, ${p.position}, ${episodeId}, ${voiceName(p.line.voice ?? "")}, ${p.line.text}, ${JSON.stringify(resume)})
    on conflict (recording, piece) do update set parked = 0, resume = excluded.resume,
      -- Handed in, but the audio is gone: it has to be read again.
      text = excluded.text, state = case when state = 'done' then 'waiting' else state end, done_at = null
  `));
}

/** Only the machines' pieces are left. False when those are in as well by now:
 * then the recording goes straight on. */
export async function park(db: Db, recording: string): Promise<boolean> {
  const rows = (await db`
    update machine_jobs set parked = 1
    where recording = ${recording} and exists (select 1 from machine_jobs o where o.recording = ${recording} and o.state <> 'done')
    returning id
  `) as unknown[];
  return rows.length > 0;
}

/** The recording is finished, or someone else reads it. */
export const leaveLine = (db: Db, recording: string) => db`delete from machine_jobs where recording = ${recording}`;

export interface About { showId?: string | null; episodeId?: string | null; slot?: string | null }

/** May this show be read by NEON's machines? The list is in Settings. */
export async function machinesMayRead(showId: string | null | undefined): Promise<boolean> {
  const { machineShows } = await getMembershipConfig();
  return machineShows.includes("all") || Boolean(showId && machineShows.includes(showId));
}

/** Why the machines can't read this recording (now), or null when they can. */
export async function machinesOut(db: Db, recording: string, voices: string[], about: About): Promise<string | null> {
  if (!(await machinesMayRead(about.showId))) return "not switched on for this show";
  const [now] = (await db`
    select
      coalesce((select min(state = 'done') from machine_jobs where recording = ${recording}), 0) as all_in,
      (select count(*) from json_each(${JSON.stringify([...new Set(voices.map(voiceName))])}) v where not exists (
        select 1 from machines m where m.enabled = 1
          and (exists (select 1 from json_each(m.voices) h where h.value = v.value) or (v.value glob ${DONATED} and m.copies = 1))
          and (m.last_seen_at > strftime('%Y-%m-%dT%H:%M:%fZ','now', ${ago(SEEN_MINUTES)})
            or exists (select 1 from machine_jobs j where j.machine_id = m.id and j.state in ('taken', 'saving') and j.taken_until > strftime('%Y-%m-%dT%H:%M:%fZ','now')))
      )) as nobody_has,
      (select count(*) from json_each(${JSON.stringify([...new Set(voices.map(voiceName).filter(isDonated))])}) v
        where not exists (select 1 from voice_donations d where 'donated-' || d.id = v.value and d.status = 'in_use')) as not_given,
      (select count(*) from machine_jobs where recording = ${recording} and state <> 'done' and tries >= ${MAX_TRIES}
        and (state = 'waiting' or taken_until < strftime('%Y-%m-%dT%H:%M:%fZ','now'))) as given_up,
      coalesce((select min(created_at) from machine_jobs where recording = ${recording}) < strftime('%Y-%m-%dT%H:%M:%fZ','now', ${ago(LONGEST_WAIT_MINUTES)}), 0) as too_long,
      coalesce((select min(created_at) from machine_jobs where recording = ${recording}) < strftime('%Y-%m-%dT%H:%M:%fZ','now', ${ago(STUCK_MINUTES)}), 0)
        and coalesce((select max(last_done_at) from machines), '') < strftime('%Y-%m-%dT%H:%M:%fZ','now', ${ago(STUCK_MINUTES)}) as stuck,
      coalesce(${about.slot ?? null} > strftime('%Y-%m-%dT%H:%M:%fZ','now')
        and ${about.slot ?? null} < strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`+${SLOT_MINUTES} minutes`}), 0) as slot_near
  `) as Record<"all_in" | "nobody_has" | "not_given" | "given_up" | "too_long" | "stuck" | "slot_near", number>[];
  // Taken back or paused, even after its last piece came in: nothing new is made with it.
  if (now.not_given) return "a donated voice isn't given any more";
  // Every piece is in: it doesn't matter who is still on.
  if (now.all_in) return null;
  if (now.nobody_has) return "no machine with this voice is on";
  if (now.given_up) return "a piece kept failing";
  if (now.stuck) return "nothing has come back";
  if (now.too_long) return "the line is too long";
  if (now.slot_near) return "it is almost time";
  return null;
}

/**
 * Every minute while anything is in line: keeps waiting recordings from being
 * taken for dead, and returns the jobs of those that have to go on, because the
 * machines can't finish them or because nobody noticed the last piece.
 */
export async function tendLine(db: Db): Promise<Job[]> {
  await db.transaction((tx) => [
    // Recordings that were cancelled or failed. A failed one that is started
    // again lines its missing pieces up anew.
    tx`
      delete from machine_jobs where created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days')
        or case when recording glob 'donation-*'
          then not exists (select 1 from voice_donations d where recording = 'donation-' || d.id and d.status = 'recording')
          when recording glob 'sample-*' then created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hours')
          when recording glob 'narrate-*'
          then not exists (select 1 from app_settings a where a.key = 'narrate_job:' || episode_id and a.value = 'running')
          else not exists (select 1 from runs r where r.id = recording and r.status = 'running') end
    `,
    tx`
      update runs set heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where status = 'running' and id in (select recording from machine_jobs where parked = 1)
    `,
    tx`
      update app_settings set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where value = 'running' and key in (select 'narrate_job:' || episode_id from machine_jobs where parked = 1 and recording glob 'narrate-*')
    `,
  ]);
  const rows = (await db`
    select j.recording, j.resume, json_group_array(distinct j.voice) as voices, e.show_id, coalesce(r.scheduled_for, e.scheduled_for) as slot,
      sum(j.state <> 'done') as missing, max(j.done_at) < strftime('%Y-%m-%dT%H:%M:%fZ','now', ${ago(FORGOTTEN_MINUTES)}) as forgotten
    from machine_jobs j join episodes e on e.id = j.episode_id left join runs r on r.id = j.recording
    where j.parked = 1 group by j.recording
  `) as { recording: string; resume: string; voices: string; show_id: string; slot: string | null; missing: number; forgotten: number | null }[];
  const go: Job[] = [];
  for (const row of rows) {
    const why = row.missing ? await machinesOut(db, row.recording, JSON.parse(row.voices) as string[], { showId: row.show_id, slot: row.slot }) : row.forgotten ? "it was forgotten" : null;
    if (!why) continue;
    // Only one of two passes at the same moment sends it on.
    const mine = (await db`update machine_jobs set parked = 0 where recording = ${row.recording} and parked = 1 returning id`) as unknown[];
    if (!mine.length) continue;
    console.warn(`[machines] ${row.recording}: ${why}`);
    go.push(JSON.parse(row.resume) as Job);
  }
  return go;
}
