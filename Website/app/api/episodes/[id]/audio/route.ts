import { runsShows } from "@/lib/auth";
import { withPlugAudio } from "@/lib/neon-plug";
import { NextResponse, after } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { requireCaller } from "@/lib/require-caller";
import { sql } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { sanitizeError } from "@/lib/errors";
import { startCloneRender } from "@/lib/clone-render";
import { scriptReview } from "@/lib/script-review";
import { checkAudioUpload, safeAudioContentType } from "@/lib/mp3";
import { recordPlay, startsPlayback } from "@/lib/plays";
import { measuredSeconds } from "@/lib/recording-length";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const ENDINGS: Record<string, string> = { "audio/wav": "wav", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/flac": "flac" };

/** Letters of any language stay. What a computer won't take in a file name goes. */
const forFileName = (text: string | null | undefined, max: number) =>
  (text ?? "").replace(/[\u0000-\u001f\u007f<>:"/\\|?*\u200b\u200e\u200f\u2028-\u202e]+/g, " ").replace(/\s+/g, " ").trim()
    .slice(0, max).replace(/\p{Cs}/gu, "").replace(/^[. ]+|[. ]+$/g, "");

/** Saves as "Show - Episode.mp3". Old browsers read the plain letters, the rest the real name. */
function saveAs(show: string | null | undefined, title: string, type: string): string {
  const ending = ENDINGS[type] ?? "mp3";
  const name = [forFileName(show, 50), forFileName(title, 90)].filter(Boolean).join(" - ") || "NEON episode";
  const letters = name.replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, "-").normalize("NFKD").replace(/[^\x20-\x7e]|[%;]/g, "").replace(/\s+/g, " ").trim();
  const plain = /[a-z0-9]/i.test(letters) ? letters : "NEON episode";
  const full = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${plain}.${ending}"; filename*=UTF-8''${full}.${ending}`;
}

// Streams the stored mp3. ?download=1 forces a file download.
async function serveAudio(req: Request, { params }: Params, headOnly: boolean) {
  const { id } = await params;
  const feedToken = new URL(req.url).searchParams.get("feed");
  const rows = (await sql`
    select e.title, e.status, s.user_id, s.title as show_title
    from episodes e
    join shows s on s.id = e.show_id
    where e.id = ${id}
      and (${feedToken} is null or (e.status = 'published' and s.is_active and s.rss_token = ${feedToken}))
  `) as { title: string; status: string; user_id: string | null; show_title: string | null }[];

  const row = rows[0];
  if (!row) return new Response("Not found", { status: 404 });

  // Without a feed token this is the owner's preview/download path, not the
  // public feed: a draft streams only to the owner or the show's maker. (With a feed token the
  // query above already requires published + a matching rss token.)
  if (!feedToken && row.status !== "published") {
    const caller = await currentCaller({
      session: await auth(),
      authHeader: req.headers.get("authorization"),
      db: sql,
    });
    if (!caller || !(runsShows(caller) || (row.user_id && row.user_id === caller.userId))) {
      return new Response("Not found", { status: 404 });
    }
  }

  const storage = getStorage();
  const stored = await storage.info(id);
  if (!stored) return new Response("Not found", { status: 404 });

  // Public fetches (the feed token is set: website player, Apple, Spotify and
  // every other app) count as a play when they start from the first byte.
  // The write runs after the response so the audio never waits on it.
  if (feedToken && req.method === "GET" && startsPlayback(req.headers.get("range"))) {
    try {
      after(() => recordPlay(sql, req, id));
    } catch {
      void recordPlay(sql, req, id); // outside a request scope (tests): write it now
    }
  }
  const { size } = stored;
  const download = new URL(req.url).searchParams.get("download");

  const headers: Record<string, string> = {
    // The stored type is clamped: older rows can carry a caller-supplied
    // type, and only real audio types ever reach a browser.
    "Content-Type": safeAudioContentType(stored.contentType),
    "Content-Length": String(size),
    "Cache-Control": "private, max-age=3600",
    "Accept-Ranges": "bytes",
  };
  if (download) {
    headers["Content-Disposition"] = saveAs(row.show_title, row.title, headers["Content-Type"]);
  }

  const range = req.headers.get("range");
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2]) || size === 0) {
      return new Response(null, {
        status: 416,
        headers: { ...headers, "Content-Length": "0", "Content-Range": `bytes */${size}` },
      });
    }

    const suffix = !match[1];
    const requestedStart = suffix
      ? BigInt(Math.max(0, size - Number(BigInt(match[2]) > BigInt(size) ? BigInt(size) : BigInt(match[2]))))
      : BigInt(match[1]);
    const requestedEnd = suffix || !match[2] ? BigInt(size - 1) : BigInt(match[2]);
    const lastByte = BigInt(size - 1);
    if ((suffix && BigInt(match[2]) === 0n) || requestedStart >= BigInt(size) || requestedStart > requestedEnd) {
      return new Response(null, {
        status: 416,
        headers: { ...headers, "Content-Length": "0", "Content-Range": `bytes */${size}` },
      });
    }

    const start = Math.max(0, Number(requestedStart));
    const end = Number(requestedEnd > lastByte ? lastByte : requestedEnd);
    const partialHeaders = {
      ...headers,
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${size}`,
    };
    return new Response(headOnly ? null : await storage.read(id, start, end - start + 1), {
      status: 206,
      headers: partialHeaders,
    });
  }

  return new Response(headOnly ? null : await storage.read(id, 0, size), { status: 200, headers });
}

export async function GET(req: Request, params: Params) {
  return serveAudio(req, params, false);
}

export async function HEAD(req: Request, params: Params) {
  return serveAudio(req, params, true);
}

// Upload a finished mp3 into this episode (Pattern A: narrate externally, e.g.
// in Muse, then upload the result here). Accepts a multipart form with a "file"
// field, or a raw audio body. Stores the bytes and leaves the episode as a draft.
export const maxDuration = 300;

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;

  // JSON starts the recording of a generated draft; multipart and raw bodies remain uploads.
  // Lowercase both sides here and in middleware (lib/api-tokens.ts) so the layers always agree.
  if ((req.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    const body = await req.json().catch(() => null);
    const runId = typeof body?.runId === "string" ? body.runId : "";
    if (!runId) return NextResponse.json({ error: "A run id is required to make audio." }, { status: 400 });
    // Members (the in-app creator) may make audio only for their own shows.
    const caller = await requireCaller(req);
    if (caller instanceof NextResponse) return caller;
    const isOwner = runsShows(caller);
    const mine = (await sql`
      select 1 as ok from episodes e join shows s on s.id = e.show_id
      where e.id = ${id} and (s.user_id = ${caller.userId} or ${isOwner})
    `) as { ok: number }[];
    if (!mine[0]) return NextResponse.json({ error: "That draft could not be found." }, { status: 409 });
    const state = (await sql`
      select r.status as run_status, e.status as episode_status, e.audio_url
      from runs r join episodes e on e.id = r.episode_id
      where r.id = ${runId} and e.id = ${id}
    `) as { run_status: string; episode_status: string; audio_url: string | null }[];
    if (!state[0]) return NextResponse.json({ error: "That draft could not be found." }, { status: 409 });
    if (state[0].run_status === "done" && (state[0].episode_status === "published" || state[0].audio_url)) {
      return NextResponse.json({ runId, complete: true, published: state[0].episode_status === "published" });
    }
    // No audio until the script is correct. An open page keeps asking while
    // the check runs, and stops when the script didn't pass.
    const review = await scriptReview(runId);
    if (review === "pending") return NextResponse.json({ runId, complete: false }, { status: 202 });
    if (review === "held") return NextResponse.json({ runId, complete: true, published: false, held: true });
    // The server records it (lib/clone-render.ts). This call starts that once,
    // then just reports it's under way. A recording that stopped starts again
    // only when someone asks for it ("resume"), not because a page is polling.
    if (state[0].run_status === "failed" && body?.resume !== true) {
      return NextResponse.json({ error: "The recording stopped. Press Make audio on the episode to carry on from where it got to." }, { status: 502 });
    }
    await startCloneRender(id, runId);
    return NextResponse.json({ runId, complete: false, recording: "server" }, { status: 202 });
  }

  // Uploads stay owner-only: check the caller owns this episode's show here,
  // not only in middleware. Every branch checks the caller.
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const isOwner = runsShows(caller);
  const episodeRows = (await sql`
    select e.id from episodes e join shows s on s.id = e.show_id
    where e.id = ${id} and (s.user_id = ${caller.userId} or ${isOwner})
  `) as { id: string }[];
  if (!episodeRows[0]) return NextResponse.json({ error: "We couldn't find that episode." }, { status: 404 });

  let bytes: Buffer;

  const reqType = req.headers.get("content-type") || "";
  try {
    if (reqType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Pick an audio file to upload." }, { status: 400 });
      }
      bytes = Buffer.from(await file.arrayBuffer());
    } else {
      // Raw body upload (e.g. a direct PUT/POST of the mp3).
      bytes = Buffer.from(await req.arrayBuffer());
    }
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeError(err, "audio upload read") },
      { status: 400 }
    );
  }

  // The bytes must be real audio, and the stored type is the detected one —
  // never the caller's Content-Type or the file's claimed type, which used
  // to be stored verbatim and served back (a text/html upload would render
  // as a page on this origin).
  const checked = checkAudioUpload(bytes);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
  // The NEON plug (plug-1 / plug-2 audio folders) opens and closes every
  // episode, uploaded (Muse) ones too. The result is one mp3.
  const plugged = await withPlugAudio(bytes, checked.contentType);
  bytes = plugged.audio;
  const contentType = plugged.contentType;

  const storage = getStorage();
  await storage.put(id, bytes, contentType);
  const audioPath = storage.url(id);
  const seconds = await measuredSeconds(bytes);
  // Finished audio publishes the episode, as Make audio does
  // (lib/narrate-episode.ts): out now, or 'scheduled' until its slot so
  // lib/publish-due.ts releases it on the minute. It stays a draft only when
  // its latest run's checks hold it (the same rule as publishIfReady), and
  // an episode that is already out or waiting for its slot keeps that
  // status. This used to set every upload back to 'draft', so replacing the
  // audio of a live episode (adding the NEON plugs, a fixed read) quietly
  // took it off the website and the mobile app until someone pushed it again.
  const rows = (await sql`
    update episodes
      set audio_url = ${audioPath},
          byte_size = ${bytes.length},
          audio_content_type = ${contentType},
          -- Their own recording: whoever read it before isn't in it any more.
          voices = null,
          duration_seconds = coalesce(${seconds}, episodes.duration_seconds),
          status = case
            when episodes.status in ('published', 'scheduled') then episodes.status
            when review.hold then 'draft'
            when episodes.scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then 'scheduled'
            else 'published' end,
          published_at = case
            when episodes.status in ('published', 'scheduled') or review.hold then episodes.published_at
            when episodes.scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then null
            else strftime('%Y-%m-%dT%H:%M:%fZ','now') end
    from (
      select coalesce((
        select (coalesce(r.error, '') like 'Held %'
          or (s.fact_check_council and coalesce(r.fact_check->'council'->>'verdict', '') <> 'pass')
          -- Current news and sports also need the A (same rule as publishIfReady);
          -- history and true crime don't (lib/research.ts needsGradeA).
          or (coalesce(r.fact_check->'grade'->>'score', '') <> 'A'
            and (exists (select 1 from json_each(s.genres) g where g.value in ('news', 'sports')) and not exists (select 1 from json_each(s.genres) h where h.value in ('history', 'true-crime')))))
        from runs r where r.episode_id = e.id order by r.started_at desc, r.id desc limit 1
      ), s.fact_check_council) as hold
      from episodes e join shows s on s.id = e.show_id
      where e.id = ${id}
    ) as review
    where episodes.id = ${id}
    returning *
  `) as unknown[];

  return NextResponse.json({ episode: rows[0] }, { status: 200 });
}
