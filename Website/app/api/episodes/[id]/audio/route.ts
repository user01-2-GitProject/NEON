import { runsShows } from "@/lib/auth";
import { withPlugAudio } from "@/lib/neon-plug";
import { NextResponse, after } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { requireCaller } from "@/lib/require-caller";
import { sql } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { sanitizeError } from "@/lib/errors";
import { generateEpisodeAudio } from "@/lib/generate-episode-audio";
import { audioLeaseActive } from "@/lib/audio-lease";
import { scriptReview } from "@/lib/script-review";
import { checkAudioUpload, safeAudioContentType } from "@/lib/mp3";
import { recordPlay, startsPlayback } from "@/lib/plays";
import { measuredSeconds } from "@/lib/recording-length";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

// Streams the stored mp3. ?download=1 forces a file download.
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const feedToken = new URL(req.url).searchParams.get("feed");
  const rows = (await sql`
    select e.title, e.status, s.user_id
    from episodes e
    join shows s on s.id = e.show_id
    where e.id = ${id}
      and (${feedToken} is null or (e.status = 'published' and s.rss_token = ${feedToken}))
  `) as { title: string; status: string; user_id: string | null }[];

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

  const stored = await getStorage().get(id);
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
  const audio = stored.bytes;
  const download = new URL(req.url).searchParams.get("download");
  const safeTitle = row.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "episode";

  const headers: Record<string, string> = {
    // The stored type is clamped: older rows can carry a caller-supplied
    // type, and only real audio types ever reach a browser.
    "Content-Type": safeAudioContentType(stored.contentType),
    "Content-Length": String(audio.length),
    "Cache-Control": "private, max-age=3600",
    "Accept-Ranges": "bytes",
  };
  if (download) {
    headers["Content-Disposition"] = `attachment; filename="${safeTitle}.mp3"`;
  }

  const range = req.headers.get("range");
  if (range) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    if (!match || audio.length === 0) {
      return new Response(null, {
        status: 416,
        headers: { ...headers, "Content-Length": "0", "Content-Range": `bytes */${audio.length}` },
      });
    }

    const requestedStart = BigInt(match[1]);
    const requestedEnd = match[2] ? BigInt(match[2]) : BigInt(audio.length - 1);
    const lastByte = BigInt(audio.length - 1);
    if (requestedStart >= BigInt(audio.length) || requestedStart > requestedEnd) {
      return new Response(null, {
        status: 416,
        headers: { ...headers, "Content-Length": "0", "Content-Range": `bytes */${audio.length}` },
      });
    }

    const start = Math.max(0, Number(requestedStart));
    const end = Number(requestedEnd > lastByte ? lastByte : requestedEnd);
    const partialHeaders = {
      ...headers,
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${audio.length}`,
    };
    return new Response(new Uint8Array(audio.subarray(start, end + 1)), {
      status: 206,
      headers: partialHeaders,
    });
  }

  return new Response(new Uint8Array(audio), { status: 200, headers });
}

// Upload a finished mp3 into this episode (Pattern A: narrate externally, e.g.
// in Muse, then upload the result here). Accepts a multipart form with a "file"
// field, or a raw audio body. Stores the bytes and leaves the episode as a draft.
export const maxDuration = 300;

// Same test as showUsesClone() in lib/clone-render.ts, kept inline so this
// module doesn't load the cloned-voice code unless a show needs it.
const usesCloneVoice = (show: { voice_id?: string | null; hosts?: { voice: string }[] | null }) =>
  [show.voice_id, ...(Array.isArray(show.hosts) ? show.hosts.map((h) => h?.voice) : [])].some((v) => /^\s*clone:/i.test(v || ""));
const startCloneRender = async (episodeId: string, runId: string) =>
  (await import("@/lib/clone-render")).startCloneRender(episodeId, runId);

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;

  // JSON starts TTS for a generated draft; multipart and raw bodies remain uploads.
  if (req.headers.get("content-type")?.includes("application/json")) {
    const body = await req.json().catch(() => null);
    const runId = typeof body?.runId === "string" ? body.runId : "";
    if (!runId) return NextResponse.json({ error: "A run id is required to make audio." }, { status: 400 });
    // Members (the in-app creator) may make audio only for their own shows.
    const caller = await requireCaller(req);
    if (caller instanceof NextResponse) return caller;
    const isOwner = runsShows(caller);
    const mine = (await sql`
      select 1 as ok, s.voice_id, s.hosts from episodes e join shows s on s.id = e.show_id
      where e.id = ${id} and (s.user_id = ${caller.userId} or ${isOwner})
    `) as { ok: number; voice_id: string | null; hosts: { name: string; voice: string }[] | null }[];
    if (!mine[0]) return NextResponse.json({ error: "That draft could not be found." }, { status: 409 });
    const state = (await sql`
      select r.status as run_status, e.status as episode_status, e.audio_url, r.tts_provider
      from runs r join episodes e on e.id = r.episode_id
      where r.id = ${runId} and e.id = ${id}
    `) as { run_status: string; episode_status: string; tts_provider: string | null; audio_url: string | null }[];
    if (!state[0]) return NextResponse.json({ error: "That draft could not be found." }, { status: 409 });
    if (state[0].run_status === "done" && (state[0].episode_status === "published" || state[0].audio_url)) {
      return NextResponse.json({ runId, complete: true, published: state[0].episode_status === "published" });
    }
    // No audio until the script is correct. An open page keeps asking while
    // the check runs, and stops when the script didn't pass.
    const review = await scriptReview(runId);
    if (review === "pending") return NextResponse.json({ runId, complete: false }, { status: 202 });
    if (review === "held") return NextResponse.json({ runId, complete: true, published: false, held: true });
    // Cloned voices record on the server (lib/clone-render.ts): this call
    // starts that once, then just reports it's under way.
    if (state[0].tts_provider === "queued" || usesCloneVoice(mine[0])) {
      if (state[0].run_status === "failed") {
        return NextResponse.json({ error: "Recording stopped. Try making a new episode from the show page." }, { status: 502 });
      }
      await startCloneRender(id, runId);
      return NextResponse.json({ runId, complete: false, recording: "server" }, { status: 202 });
    }
    // The server is already making this audio (see lib/finish-episode-audio.ts).
    // Don't voice a chunk here too: answer "not done yet" and let the page keep asking.
    if (await audioLeaseActive(runId)) {
      return NextResponse.json({ runId, complete: false }, { status: 202 });
    }
    const claimed = (await sql`
      update runs set status = 'running',
        error = case when error like 'Held %' then error end, heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), finished_at = null
      where id = ${runId} and episode_id = ${id} and status in ('done', 'failed')
      returning id
    `) as { id: string }[];
    if (!claimed[0] && state[0].run_status !== "running") {
      const active = (await sql`
        select id from runs where id = ${runId} and episode_id = ${id} and status = 'running'
      `) as { id: string }[];
      if (!active[0]) return NextResponse.json({ error: "That draft could not be found." }, { status: 409 });
    }
    try {
      const result = await generateEpisodeAudio(id, runId);
      return NextResponse.json({ runId, complete: result.complete }, { status: result.complete ? 200 : 202 });
    } catch (err) {
      return NextResponse.json({ runId, error: sanitizeError(err, "episode audio generation") }, { status: 500 });
    }
  }

  const episodeRows = (await sql`select id from episodes where id = ${id}`) as { id: string }[];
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
  const rows = (await sql`
    update episodes
      set audio_url = ${audioPath},
          byte_size = ${bytes.length},
          audio_content_type = ${contentType},
          duration_seconds = coalesce(${seconds}, duration_seconds),
          status = 'draft'
    where id = ${id}
    returning *
  `) as unknown[];

  return NextResponse.json({ episode: rows[0] }, { status: 200 });
}
