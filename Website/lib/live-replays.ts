// Recorded lives (PLAN.md L3/L4). An owner uploads a cropped screen recording
// in parts straight into R2 (a long recording is far bigger than one request
// can carry), it waits as a draft, and an owner's Approve puts it on the LIVE
// tab under "Previously recorded live" for everyone. Hide puts it back to a
// draft. The app never deletes a replay.
import type { Caller } from "@/lib/current-user";
import { LiveError, UUID_RE, isLiveOwner } from "@/lib/live";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export type ReplayStatus = "uploading" | "draft" | "approved";

export type LiveReplay = {
  id: string;
  session_id: string | null;
  title: string;
  topic: string | null;
  recorded_on: string | null;
  duration_seconds: number | null;
  status: ReplayStatus;
  content_type: string;
  byte_size: number;
  has_poster: boolean;
  created_at: string;
  approved_at: string | null;
};

export const REPLAY_TITLE_MAX = 120;
export const REPLAY_TOPIC_MAX = 200;
// Every part but the last is exactly this size (R2 needs equal parts, at
// least 5 MiB). 20 MiB keeps one request well under the website's limit.
export const REPLAY_PART_SIZE = 20 * 1024 * 1024;
export const REPLAY_MAX_BYTES = 10 * 1024 * 1024 * 1024;
export const POSTER_MAX_BYTES = 5 * 1024 * 1024;
export const REPLAY_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"] as const;
export const POSTER_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

// The slice of the R2 binding this file uses (tests pass a fake).
export type ReplayUpload = {
  uploadPart(partNumber: number, value: ArrayBuffer | Uint8Array): Promise<{ partNumber: number; etag: string }>;
  complete(parts: { partNumber: number; etag: string }[]): Promise<unknown>;
};
export type ReplayBucket = {
  createMultipartUpload(key: string, opts?: { httpMetadata?: { contentType?: string } }): Promise<{ uploadId: string }>;
  resumeMultipartUpload(key: string, uploadId: string): ReplayUpload;
  put(key: string, value: ArrayBuffer | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  head(key: string): Promise<{ size: number; httpMetadata?: { contentType?: string } } | null>;
  get(key: string, opts?: { range?: { offset: number; length: number } }): Promise<{ body: ReadableStream; size: number; httpMetadata?: { contentType?: string } } | null>;
};

export async function replayBucket(): Promise<ReplayBucket> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = await getCloudflareContext({ async: true });
  const bucket = (env as unknown as { AUDIO?: ReplayBucket }).AUDIO;
  if (!bucket) throw new LiveError("Video storage isn't switched on here.", 503);
  return bucket;
}

export const videoKey = (id: string) => `replays/${id}/video`;
export const posterKey = (id: string) => `replays/${id}/poster`;

export function partCount(byteSize: number): number {
  return Math.max(1, Math.ceil(byteSize / REPLAY_PART_SIZE));
}

export function partLength(byteSize: number, partNumber: number): number {
  const parts = partCount(byteSize);
  return partNumber < parts ? REPLAY_PART_SIZE : byteSize - REPLAY_PART_SIZE * (parts - 1);
}

function fields(body: unknown): Record<string, unknown> {
  return body !== null && typeof body === "object" ? Object.fromEntries(Object.entries(body)) : {};
}

function cleanText(value: unknown, field: string, max: number, required: boolean): string | null {
  if (value == null || value === "") {
    if (required) throw new LiveError(`${field} is required`, 400);
    return null;
  }
  if (typeof value !== "string") throw new LiveError(`${field} must be text`, 400);
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) {
    if (required) throw new LiveError(`${field} is required`, 400);
    return null;
  }
  if (trimmed.length > max) throw new LiveError(`${field} is limited to ${max} characters`, 400);
  return trimmed;
}

function cleanDay(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new LiveError("recorded_on must be a date like 2026-12-28", 400);
  }
  return value;
}

function cleanDuration(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1 || n > 86400) throw new LiveError("duration_seconds must be 1 to 86400", 400);
  return n;
}

export type NewReplay = {
  title: string;
  topic: string | null;
  recordedOn: string | null;
  contentType: string;
  byteSize: number;
  sessionId: string | null;
};

export function checkNewReplay(body: unknown): NewReplay {
  const input = fields(body);
  const title = cleanText(input.title, "title", REPLAY_TITLE_MAX, true) as string;
  const topic = cleanText(input.topic, "topic", REPLAY_TOPIC_MAX, false);
  const recordedOn = cleanDay(input.recorded_on);
  const contentType = typeof input.content_type === "string" ? input.content_type.toLowerCase().split(";")[0].trim() : "";
  if (!(REPLAY_VIDEO_TYPES as readonly string[]).includes(contentType)) {
    throw new LiveError("The recording must be an MP4, WebM or MOV video.", 400);
  }
  const byteSize = Number(input.byte_size);
  if (!Number.isInteger(byteSize) || byteSize < 1) throw new LiveError("byte_size is required", 400);
  if (byteSize > REPLAY_MAX_BYTES) throw new LiveError("The recording is limited to 10 GB.", 400);
  const sessionId = input.session_id == null || input.session_id === "" ? null : input.session_id;
  if (sessionId !== null && (typeof sessionId !== "string" || !UUID_RE.test(sessionId))) throw new LiveError("invalid session_id", 400);
  return { title, topic, recordedOn, contentType, byteSize, sessionId };
}

function requireOwner(caller: Caller) {
  if (!isLiveOwner(caller)) throw new LiveError("You don't have permission to do that.", 403);
}

export async function getReplay(db: SqlFn, id: string): Promise<LiveReplay | null> {
  if (!UUID_RE.test(id)) return null;
  const rows = (await db`
    select id, session_id, title, topic, recorded_on, duration_seconds, status, content_type, byte_size, has_poster, created_at, approved_at
    from live_replays where id = ${id} limit 1
  `) as LiveReplay[];
  return rows[0] ?? null;
}

/** Approved replays for everyone; owners also see drafts and unfinished uploads. */
export async function listReplays(db: SqlFn, opts: { includeDrafts?: boolean } = {}): Promise<LiveReplay[]> {
  if (opts.includeDrafts) {
    return (await db`
      select id, session_id, title, topic, recorded_on, duration_seconds, status, content_type, byte_size, has_poster, created_at, approved_at
      from live_replays
      order by case status when 'approved' then 1 else 0 end, coalesce(recorded_on, substr(created_at, 1, 10)) desc, created_at desc
      limit 60
    `) as LiveReplay[];
  }
  return (await db`
    select id, session_id, title, topic, recorded_on, duration_seconds, status, content_type, byte_size, has_poster, created_at, approved_at
    from live_replays where status = 'approved'
    order by coalesce(recorded_on, substr(created_at, 1, 10)) desc, created_at desc
    limit 24
  `) as LiveReplay[];
}

/** Starts the upload: a draft row and an R2 upload that takes the parts. */
export async function createReplay(db: SqlFn, bucket: ReplayBucket, caller: Caller, input: NewReplay) {
  requireOwner(caller);
  const rows = (await db`
    insert into live_replays (session_id, title, topic, recorded_on, content_type, byte_size, created_by)
    values (${input.sessionId}, ${input.title}, ${input.topic}, ${input.recordedOn}, ${input.contentType}, ${input.byteSize}, ${caller.userId})
    returning id
  `) as { id: string }[];
  const id = rows[0].id;
  const { uploadId } = await bucket.createMultipartUpload(videoKey(id), { httpMetadata: { contentType: input.contentType } });
  await db`update live_replays set upload_id = ${uploadId} where id = ${id}`;
  return { id, part_size: REPLAY_PART_SIZE, parts: partCount(input.byteSize) };
}

async function uploading(db: SqlFn, id: string): Promise<{ byte_size: number; upload_id: string }> {
  if (!UUID_RE.test(id)) throw new LiveError("We couldn't find that replay.", 404);
  const rows = (await db`select status, byte_size, upload_id from live_replays where id = ${id} limit 1`) as {
    status: ReplayStatus;
    byte_size: number;
    upload_id: string | null;
  }[];
  const row = rows[0];
  if (!row) throw new LiveError("We couldn't find that replay.", 404);
  if (row.status !== "uploading" || !row.upload_id) throw new LiveError("This replay has already finished uploading.", 409);
  return { byte_size: row.byte_size, upload_id: row.upload_id };
}

export async function uploadReplayPart(db: SqlFn, bucket: ReplayBucket, caller: Caller, id: string, partNumber: number, bytes: Uint8Array) {
  requireOwner(caller);
  const row = await uploading(db, id);
  const parts = partCount(row.byte_size);
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > parts) throw new LiveError(`part must be 1 to ${parts}`, 400);
  const expected = partLength(row.byte_size, partNumber);
  if (bytes.byteLength !== expected) throw new LiveError(`part ${partNumber} must be ${expected} bytes`, 400);
  const part = await bucket.resumeMultipartUpload(videoKey(id), row.upload_id).uploadPart(partNumber, bytes);
  return { partNumber: part.partNumber, etag: part.etag };
}

export async function completeReplay(db: SqlFn, bucket: ReplayBucket, caller: Caller, id: string, body: unknown) {
  requireOwner(caller);
  const row = await uploading(db, id);
  const input = fields(body);
  const parts = Array.isArray(input.parts) ? input.parts.map(fields) : [];
  const count = partCount(row.byte_size);
  const list = parts
    .map((p) => ({ partNumber: Number(p.partNumber), etag: typeof p.etag === "string" ? p.etag : "" }))
    .sort((a, b) => a.partNumber - b.partNumber);
  if (list.length !== count || list.some((p, i) => p.partNumber !== i + 1 || !p.etag)) {
    throw new LiveError(`All ${count} parts are needed to finish the upload.`, 400);
  }
  const duration = cleanDuration(input.duration_seconds);
  await bucket.resumeMultipartUpload(videoKey(id), row.upload_id).complete(list);
  const head = await bucket.head(videoKey(id));
  if (!head || head.size !== row.byte_size) throw new LiveError("The upload didn't arrive whole. Please try it again.", 502);
  await db`update live_replays set status = 'draft', upload_id = null, duration_seconds = ${duration} where id = ${id}`;
  return getReplay(db, id);
}

export async function updateReplay(db: SqlFn, caller: Caller, id: string, body: unknown) {
  requireOwner(caller);
  const current = await getReplay(db, id);
  if (!current) throw new LiveError("We couldn't find that replay.", 404);
  const input = fields(body);
  const title = input.title === undefined ? current.title : (cleanText(input.title, "title", REPLAY_TITLE_MAX, true) as string);
  const topic = input.topic === undefined ? current.topic : cleanText(input.topic, "topic", REPLAY_TOPIC_MAX, false);
  const recordedOn = input.recorded_on === undefined ? current.recorded_on : cleanDay(input.recorded_on);
  let status = current.status;
  if (input.status !== undefined) {
    if (input.status !== "approved" && input.status !== "draft") throw new LiveError("status must be 'approved' or 'draft'", 400);
    if (current.status === "uploading") throw new LiveError("Finish the upload before approving it.", 409);
    status = input.status;
  }
  const approvedAt = status === "approved" ? current.approved_at ?? new Date().toISOString() : null;
  await db`
    update live_replays set title = ${title}, topic = ${topic}, recorded_on = ${recordedOn}, status = ${status}, approved_at = ${approvedAt}
    where id = ${id}
  `;
  return getReplay(db, id);
}

export async function putReplayPoster(db: SqlFn, bucket: ReplayBucket, caller: Caller, id: string, bytes: Uint8Array, contentType: string) {
  requireOwner(caller);
  const current = await getReplay(db, id);
  if (!current) throw new LiveError("We couldn't find that replay.", 404);
  const type = contentType.toLowerCase().split(";")[0].trim();
  if (!(POSTER_TYPES as readonly string[]).includes(type)) throw new LiveError("The picture must be a JPEG, PNG or WebP.", 400);
  if (bytes.byteLength < 1 || bytes.byteLength > POSTER_MAX_BYTES) throw new LiveError("The picture is limited to 5 MB.", 400);
  await bucket.put(posterKey(id), bytes, { httpMetadata: { contentType: type } });
  await db`update live_replays set has_poster = 1 where id = ${id}`;
  return getReplay(db, id);
}

/** Approved replays are for everyone; drafts and uploads only for owners. */
export function canWatch(replay: LiveReplay | null, caller: Caller | null): boolean {
  if (!replay) return false;
  if (replay.status === "approved") return true;
  return caller !== null && isLiveOwner(caller);
}

/** Parses a single "bytes=a-b" range against a size; null means the whole file, "bad" a 416. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null | "bad" {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || size === 0) return "bad";
  let start: number;
  let end: number;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (suffix === 0) return "bad";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  if (start >= size || start > end) return "bad";
  return { start, end };
}

/** Streams an R2 object with Range support (video seeking needs it). */
export async function serveReplayObject(req: Request, bucket: ReplayBucket, key: string, cacheControl: string): Promise<Response> {
  const head = await bucket.head(key);
  if (!head) return Response.json({ error: "We couldn't find that replay." }, { status: 404 });
  const size = head.size;
  const headers: Record<string, string> = {
    "Content-Type": head.httpMetadata?.contentType || "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
  };
  const range = parseRange(req.headers.get("range"), size);
  if (range === "bad") return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
  const start = range?.start ?? 0;
  const end = range?.end ?? size - 1;
  const length = end - start + 1;
  headers["Content-Length"] = String(length);
  if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  if (req.method === "HEAD") return new Response(null, { status: range ? 206 : 200, headers });
  const obj = await bucket.get(key, { range: { offset: start, length } });
  if (!obj) return Response.json({ error: "We couldn't find that replay." }, { status: 404 });
  return new Response(obj.body, { status: range ? 206 : 200, headers });
}
