// Microsoft's and Kokoro's free voices stand in for each other. When one of the
// two can't read an episode, the whole episode is read in the nearest voices of
// the other, so nobody's voice changes half way. The episode remembers it
// (episodes.voices), and its page and the show's page say so.
//
// Microsoft also stands in for NEON's own machines (lib/machine-jobs.ts): when
// none is on, or they can't finish in time. They never stand in for anyone.
// So it does for a donated voice that was taken back, or whose donor (or NEON)
// doesn't want it to read this script (lib/voice-donation-script.ts).
import { createHash } from "node:crypto";
import { sql as siteSql } from "@/lib/db";
import { KokoroClosedError, kokoroOpen, takeKokoroLetters } from "@/lib/kokoro";
import { leaveLine, machinesOut, type About } from "@/lib/machine-jobs";
import { forMember } from "@/lib/resources";
import { resolveTtsConfig } from "@/lib/settings";
import { speakerRuns, type TtsHost } from "@/lib/tts";
import { voicesMayRead, type Donor } from "@/lib/voice-donation-script";
import { DEFAULT_EDGE_VOICE, donationOf, standInVoices, voiceSource, type FreeSource } from "@/lib/voices";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export interface Cast { voiceId: string | null; hosts: TtsHost[] | null }
/** `out`: the service this recording goes without. */
export interface CastNow extends Cast { out: FreeSource | null; /** Donated voices that read it. */ donated?: string[] }

/** Failures in a row before the other service steps in. Each one is already
 * several tries, some minutes apart (lib/retry-wait.ts). */
const FAILURES = 3;
interface Note { failed: number; out: FreeSource | null; counted: boolean; machinesOut?: boolean; /** The script and donors' wishes that were checked, as a fingerprint. */ mayRead?: string }
const keyOf = (jobId: string) => `episode_voices:${jobId}`;

/** What happened in this recording so far. A day later it starts afresh. */
async function noteOf(db: SqlFn, jobId: string): Promise<Note | null> {
  const [row] = (await db`
    select value from app_settings where key = ${keyOf(jobId)} and updated_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 days')
  `) as { value: string }[];
  return row ? (JSON.parse(row.value) as Note) : null;
}

async function keep(db: SqlFn, jobId: string, note: Note): Promise<void> {
  await db`
    insert into app_settings (key, value, updated_at) values (${keyOf(jobId)}, ${JSON.stringify(note)}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
  `;
  await db`delete from app_settings where key glob 'episode_voices:*' and updated_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days')`;
}

const voicesOf = ({ voiceId, hosts }: Cast) => [voiceId, ...(hosts ?? []).map((h) => h.voice)];
const uses = (cast: Cast, source: FreeSource) => voicesOf(cast).some((v) => voiceSource(v) === source);

/** The show's voices with every voice of `out` replaced by one of the other service. */
export function recast(cast: Cast, out: FreeSource, donated?: ReadonlyMap<string, "man" | "woman">): Cast {
  const swap = standInVoices(voicesOf(cast), out, donated);
  const other = (v: string | null) => (v && swap.get(v)) || v;
  return { voiceId: other(cast.voiceId), hosts: cast.hosts?.map((h) => ({ ...h, voice: other(h.voice) ?? h.voice })) ?? null };
}

const donatedIn = (cast: Cast) => [...new Set(voicesOf(cast).map(donationOf).filter((id): id is string => Boolean(id)))];

/** The same, and a donated voice gets the kind of voice its donor named. */
export async function recastFor(db: SqlFn, cast: Cast, out: FreeSource): Promise<Cast> {
  const ids = out === "pocket" ? donatedIn(cast) : [];
  const kinds = ids.length ? ((await db`select id, stand_in from voice_donations where id in (select value from json_each(${JSON.stringify(ids)}))`) as { id: string; stand_in: "man" | "woman" }[]) : [];
  return recast(cast, out, new Map(kinds.map((k) => [k.id, k.stand_in])));
}

/** Is every one of these still given? Asked right before an episode is finished:
 * a voice can be taken back while its pieces are being joined. */
export async function stillGiven(db: SqlFn, ids: string[] | undefined): Promise<boolean> {
  if (!ids?.length) return true;
  const [row] = (await db`select count(*) as n from voice_donations where status = 'in_use' and id in (select value from json_each(${JSON.stringify(ids)}))`) as { n: number }[];
  return row.n === ids.length;
}

/** Null when these donated voices may read this script. `asked`: what the last yes was about. */
async function mayNot(db: SqlFn, ids: string[], script: string, asked?: string): Promise<{ why: string } | { yes: string }> {
  const donors = (await db`select limits from voice_donations where id in (select value from json_each(${JSON.stringify(ids)})) order by id`) as { limits: string }[];
  const wishes: Donor[] = donors.map((d) => ({ limits: JSON.parse(d.limits) as string[] }));
  const yes = createHash("sha256").update(JSON.stringify([ids, wishes, script])).digest("hex");
  return asked === yes || (await voicesMayRead(script, wishes)) ? { yes } : { why: "the script isn't for this donated voice, or couldn't be checked" };
}

/** The letters of the script that are read in a Kokoro voice. */
function kokoroLetters(cast: Cast, script: string): number {
  const turns = cast.hosts && cast.hosts.length > 1 ? speakerRuns(script, cast.hosts) : [];
  if (!turns.length) return voiceSource(cast.voiceId) === "kokoro" ? script.length : 0;
  return turns.reduce((n, t) => n + (voiceSource(t.voice || cast.voiceId) === "kokoro" ? t.text.length : 0), 0);
}

/**
 * Who reads this recording. Before its first Kokoro piece the whole episode is
 * counted against today's limit, so the limit can't stop it half way; if it
 * doesn't fit, or Kokoro is closed, Microsoft's voices read it from the start.
 */
export async function castVoices(jobId: string, chosen: Cast, script: string, db: SqlFn = siteSql, about: About = {}): Promise<CastNow> {
  let cast = chosen;
  const machines = uses(chosen, "pocket");
  let note = machines || uses(cast, "kokoro") || uses(cast, "edge") || !cast.voiceId ? await noteOf(db, jobId) : null;
  if (machines) {
    const voices = voicesOf(chosen).filter((v): v is string => voiceSource(v) === "pocket");
    const donated = donatedIn(chosen);
    // Switched off, or on its way out: nothing new is made with a given voice.
    const off = donated.length && !["on", "test"].includes(process.env.VOICE_DONATIONS ?? "") ? "donated voices are switched off" : null;
    let why = note?.machinesOut ? null : off ?? await machinesOut(db as typeof siteSql, jobId, voices, about);
    if (donated.length && !why && !note?.machinesOut) {
      const answer = await mayNot(db, donated, script, note?.mayRead);
      if ("why" in answer) why = answer.why;
      else if (note?.mayRead !== answer.yes) {
        note = { failed: 0, out: null, counted: false, ...note, mayRead: answer.yes };
        await keep(db, jobId, note);
      }
    }
    if (why) {
      console.warn(`[machines] ${jobId}: a stand-in reads it, ${why}`);
      note = { failed: 0, out: null, counted: false, ...note, machinesOut: true };
      await keep(db, jobId, note);
      await leaveLine(db as typeof siteSql, jobId);
    }
    if (note?.machinesOut) cast = await recastFor(db, chosen, "pocket");
  }
  const now = await freeVoices(jobId, cast, script, note, db);
  return { ...now, out: now.out ?? (note?.machinesOut ? "pocket" : null), ...(donatedIn(now).length ? { donated: donatedIn(now) } : {}) };
}

async function freeVoices(jobId: string, cast: Cast, script: string, note: Note | null, db: SqlFn): Promise<CastNow> {
  if (note?.out) return { ...recast(withDefault(cast, note.out), note.out), out: note.out };
  if (!uses(cast, "kokoro") || note?.counted) return { ...cast, out: null };
  const letters = kokoroLetters(cast, script);
  if (!letters) return { ...cast, out: null };
  const open = (await kokoroOpen()) && (await takeKokoroLetters(db, letters));
  await keep(db, jobId, { ...note, failed: note?.failed ?? 0, out: open ? null : "kokoro", counted: open });
  return open ? { ...cast, out: null } : { ...recast(cast, "kokoro"), out: "kokoro" };
}

/** A show with no voice of its own is read by Microsoft's usual one, so when
 * Microsoft is out that voice needs naming to be replaced. */
const withDefault = (cast: Cast, out: FreeSource): Cast =>
  out === "edge" && !cast.voiceId ? { ...cast, voiceId: `edge:${DEFAULT_EDGE_VOICE}` } : cast;

/**
 * After a piece failed: true when the other service takes over, so the recording
 * goes on at once. False: try the same voice again later, as always.
 */
export async function standInAfter(jobId: string, err: unknown, chosen: Cast, script: string, db: SqlFn = siteSql): Promise<boolean> {
  const closed = err instanceof KokoroClosedError;
  const message = err instanceof Error ? err.message : String(err);
  const out: FreeSource | null = closed || /^Free voice failed \(Kokoro/.test(message) ? "kokoro" : /^Free voice failed \(Microsoft/.test(message) ? "edge" : null;
  if (!out) return false;
  const note = (await noteOf(db, jobId)) ?? { failed: 0, out: null, counted: false };
  // The stand-in failed too: nobody is left.
  if (note.out) return false;
  const cast = note.machinesOut ? await recastFor(db, chosen, "pocket") : chosen;
  const failed = note.failed + 1;
  let ready = closed || failed >= FAILURES;
  if (ready && out === "edge") {
    // With no voice picked, the site's own setting may not be Microsoft at all.
    const named = cast.voiceId || (await resolveTtsConfig()).provider === "edge" || forMember() ? withDefault(cast, out) : cast;
    const letters = kokoroLetters(recast(named, out), script) - (note.counted ? kokoroLetters(cast, script) : 0);
    ready = (await kokoroOpen()) && (await takeKokoroLetters(db, letters));
  }
  await keep(db, jobId, { ...note, failed, out: ready ? out : null });
  return ready;
}

/** The recording is finished. */
export async function forgetCast(jobId: string, db: SqlFn = siteSql): Promise<void> {
  await db`delete from app_settings where key = ${keyOf(jobId)}`;
  await leaveLine(db as typeof siteSql, jobId);
}
