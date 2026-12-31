import type { S3Client } from "@aws-sdk/client-s3";
import { sql } from "@/lib/db";

export interface StorageProvider {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ bytes: Buffer; contentType: string } | null>;
  /** Size and type without loading the audio: an hour is about 58 MB. */
  info(key: string): Promise<{ size: number; contentType: string } | null>;
  /** `length` bytes from `offset`, streamed where the storage can. */
  read(key: string, offset: number, length: number): Promise<BodyInit | null>;
  /** Saves audio of a known size from chunks, holding one chunk at a time. */
  putChunks(key: string, chunks: AsyncIterable<Uint8Array>, size: number, contentType: string): Promise<void>;
  /** Recorded pieces of an unfinished episode (lib/episode-pieces.ts). */
  putPiece(jobId: string, name: string, bytes: Uint8Array): Promise<void>;
  getPiece(jobId: string, name: string): Promise<Uint8Array | null>;
  listPieces(jobId: string): Promise<{ name: string; size: number }[]>;
  deletePiece(jobId: string, name: string): Promise<void>;
  deletePieces(jobId: string): Promise<void>;
  delete(key: string): Promise<void>;
  url(key: string): string;
  putLiveTurn(key: string, bytes: Buffer, contentType: string): Promise<void>;
  getLiveTurn(key: string): Promise<{ bytes: Buffer; contentType: string } | null>;
  /** Episode artwork (one picture per episode), kept beside the audio. */
  putEpisodeArt(episodeId: string, bytes: Buffer, contentType: string): Promise<void>;
  getEpisodeArt(episodeId: string): Promise<{ bytes: Buffer; contentType: string } | null>;
  deleteEpisodeArt(episodeId: string): Promise<void>;
}

export const EPISODE_ART_NEEDS_BUCKET = "Episode pictures need file storage (R2), which isn't switched on here.";

// Only R2 streams and keeps pieces for real. The other providers (tests, local
// dev) load whole files and keep pieces in this process.
abstract class WholeFileStorage {
  private static readonly pieces = new Map<string, Map<string, Uint8Array>>();
  abstract get(key: string): Promise<{ bytes: Buffer; contentType: string } | null>;
  abstract put(key: string, bytes: Buffer, contentType: string): Promise<void>;

  async info(key: string) {
    const file = await this.get(key);
    return file && { size: file.bytes.length, contentType: file.contentType };
  }
  async read(key: string, offset: number, length: number): Promise<BodyInit | null> {
    const file = await this.get(key);
    return file && new Uint8Array(file.bytes.subarray(offset, offset + length));
  }
  async putChunks(key: string, chunks: AsyncIterable<Uint8Array>, _size: number, contentType: string) {
    const all: Uint8Array[] = [];
    for await (const chunk of chunks) all.push(chunk);
    await this.put(key, Buffer.concat(all), contentType);
  }
  async putPiece(jobId: string, name: string, bytes: Uint8Array) {
    const job = WholeFileStorage.pieces.get(jobId) ?? new Map<string, Uint8Array>();
    WholeFileStorage.pieces.set(jobId, job.set(name, bytes));
  }
  async getPiece(jobId: string, name: string) {
    return WholeFileStorage.pieces.get(jobId)?.get(name) ?? null;
  }
  async listPieces(jobId: string) {
    return [...(WholeFileStorage.pieces.get(jobId) ?? [])].map(([name, bytes]) => ({ name, size: bytes.length }));
  }
  async deletePiece(jobId: string, name: string) {
    WholeFileStorage.pieces.get(jobId)?.delete(name);
  }
  async deletePieces(jobId: string) {
    WholeFileStorage.pieces.delete(jobId);
  }
}

export class DatabaseStorage extends WholeFileStorage implements StorageProvider {
  constructor(private readonly db: typeof sql = sql) {
    super();
  }
  async put(key: string, bytes: Buffer, contentType: string) {
    await this.db`
      insert into episode_audio (episode_id, content_type, data)
      values (${key}, ${contentType}, ${bytes})
      on conflict (episode_id) do update
        set content_type = excluded.content_type, data = excluded.data
    `;
  }

  async get(key: string) {
    const rows = (await this.db`
      select content_type, data from episode_audio where episode_id = ${key}
    `) as { content_type: string; data: Buffer }[];
    return rows[0] ? { bytes: Buffer.from(rows[0].data), contentType: rows[0].content_type } : null;
  }

  url(key: string) {
    return `/api/episodes/${key}/audio`;
  }

  async delete(key: string) {
    await this.db`delete from episode_audio where episode_id = ${key}`;
  }

  async putLiveTurn(key: string, bytes: Buffer, contentType: string) {
    await this.db`
      insert into live_turn_audio (turn_id, content_type, data)
      values (${key}, ${contentType}, ${bytes})
      on conflict (turn_id) do update set content_type = excluded.content_type, data = excluded.data
    `;
  }

  async getLiveTurn(key: string) {
    const rows = (await this.db`
      select content_type, data from live_turn_audio where turn_id = ${key}
    `) as { content_type: string; data: Buffer }[];
    return rows[0] ? { bytes: Buffer.from(rows[0].data), contentType: rows[0].content_type } : null;
  }

  // Pictures stay out of the database (D1 rows are capped at 2 MB), so the
  // database-only setup used in local dev has no episode art.
  async putEpisodeArt(): Promise<void> {
    throw new Error(EPISODE_ART_NEEDS_BUCKET);
  }
  async getEpisodeArt() {
    return null;
  }
  async deleteEpisodeArt() {}
}

// The AWS SDK is only imported when STORAGE_PROVIDER=s3. Production runs on
// R2 through the Worker binding, so keeping it out of module scope saves the
// Worker from evaluating ~700 KB of SDK code it never uses.
const s3sdk = () => import("@aws-sdk/client-s3");
type S3Sender = Pick<S3Client, "send">;

export class S3Storage extends WholeFileStorage implements StorageProvider {
  private clientPromise?: Promise<S3Sender>;
  private readonly bucket = process.env.S3_BUCKET!;

  constructor(private readonly injected?: S3Sender) {
    super();
    const endpoint = process.env.S3_ENDPOINT;
    const accessKeyId = process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
    if (!endpoint || !this.bucket || !accessKeyId || !secretAccessKey) {
      throw new Error("S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are required when STORAGE_PROVIDER=s3");
    }
  }

  private client(): Promise<S3Sender> {
    if (this.injected) return Promise.resolve(this.injected);
    this.clientPromise ??= s3sdk().then(({ S3Client }) => {
      const endpoint = process.env.S3_ENDPOINT!;
      return new S3Client({
        endpoint,
        region: process.env.S3_REGION || (endpoint.includes("r2.cloudflarestorage.com") ? "auto" : "us-east-1"),
        credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
        forcePathStyle: true,
      });
    });
    return this.clientPromise;
  }

  async put(key: string, bytes: Buffer, contentType: string) {
    const { PutObjectCommand } = await s3sdk();
    await (await this.client()).send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: bytes, ContentType: contentType }));
  }

  async get(key: string) {
    const { GetObjectCommand } = await s3sdk();
    const result = await (await this.client()).send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!result.Body) return null;
    return {
      bytes: Buffer.from(await result.Body.transformToByteArray()),
      contentType: result.ContentType || "audio/mpeg",
    };
  }

  async delete(key: string) {
    const { DeleteObjectCommand } = await s3sdk();
    await (await this.client()).send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async putLiveTurn(key: string, bytes: Buffer, contentType: string) {
    await this.put(`live/${key}`, bytes, contentType);
  }

  async getLiveTurn(key: string) {
    try {
      return await this.get(`live/${key}`);
    } catch (err) {
      if (err && typeof err === "object" && "name" in err && err.name === "NoSuchKey") return null;
      throw err;
    }
  }

  async putEpisodeArt(episodeId: string, bytes: Buffer, contentType: string) {
    await this.put(`episode-art/${episodeId}`, bytes, contentType);
  }

  async getEpisodeArt(episodeId: string) {
    try {
      return await this.get(`episode-art/${episodeId}`);
    } catch (err) {
      if (err && typeof err === "object" && "name" in err && err.name === "NoSuchKey") return null;
      throw err;
    }
  }

  async deleteEpisodeArt(episodeId: string) {
    await this.delete(`episode-art/${episodeId}`);
  }

  url(key: string) {
    const base = process.env.S3_PUBLIC_BASE_URL;
    return base ? `${base.replace(/\/$/, "")}/${key}` : `/api/episodes/${key}/audio`;
  }
}

type R2Head = { key: string; size: number; httpMetadata?: { contentType?: string } };
type R2Object = R2Head & { arrayBuffer(): Promise<ArrayBuffer>; body: ReadableStream<Uint8Array> };
export type R2BucketLike = {
  put(key: string, value: ArrayBuffer | Uint8Array | ReadableStream, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string, opts?: { range?: { offset: number; length: number } }): Promise<R2Object | null>;
  head(key: string): Promise<R2Head | null>;
  list(opts: { prefix: string; cursor?: string }): Promise<{ objects: R2Head[]; truncated: boolean; cursor?: string }>;
  delete(key: string | string[]): Promise<void>;
};

// Workers global: a stream that knows its length, which R2 needs up front.
declare const FixedLengthStream: new (size: number) => { readable: ReadableStream; writable: WritableStream<Uint8Array> };

// A donated voice has a folder of its own (lib/voice-donation.ts): what is under
// episode-pieces/ is thrown away after a week.
const piecePrefix = (jobId: string) => (/^donation-[0-9a-f]{32}$/.test(jobId) ? `voice-donations/${jobId.slice(9)}/` : `episode-pieces/${jobId}/`);

// Cloudflare R2 through the Worker's AUDIO binding (no keys needed).
// Episodes live at episodes/<id>, live-turn clips at live/<id>.
export class R2Storage implements StorageProvider {
  constructor(private readonly bucket?: R2BucketLike) {}

  private async b(): Promise<R2BucketLike> {
    if (this.bucket) return this.bucket;
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const bucket = (env as unknown as { AUDIO?: R2BucketLike }).AUDIO;
    if (!bucket) throw new Error("R2 binding AUDIO is not configured");
    return bucket;
  }

  private async load(key: string) {
    const obj = await (await this.b()).get(key);
    if (!obj) return null;
    return { bytes: Buffer.from(await obj.arrayBuffer()), contentType: obj.httpMetadata?.contentType || "audio/mpeg" };
  }

  async put(key: string, bytes: Buffer, contentType: string) {
    await (await this.b()).put(`episodes/${key}`, bytes, { httpMetadata: { contentType } });
  }
  get(key: string) {
    return this.load(`episodes/${key}`);
  }
  async info(key: string) {
    const head = await (await this.b()).head(`episodes/${key}`);
    return head && { size: head.size, contentType: head.httpMetadata?.contentType || "audio/mpeg" };
  }
  async read(key: string, offset: number, length: number) {
    if (!length) return new Uint8Array();
    return (await (await this.b()).get(`episodes/${key}`, { range: { offset, length } }))?.body ?? null;
  }
  async putChunks(key: string, chunks: AsyncIterable<Uint8Array>, size: number, contentType: string) {
    const bucket = await this.b();
    const { readable, writable } = new FixedLengthStream(size);
    const writer = writable.getWriter();
    const write = async () => {
      try {
        for await (const chunk of chunks) await writer.write(chunk);
        await writer.close();
      } catch (err) {
        // Fails the upload too, so a half-written episode is never saved.
        await writer.abort(err).catch(() => {});
        throw err;
      }
    };
    await Promise.all([write(), bucket.put(`episodes/${key}`, readable, { httpMetadata: { contentType } })]);
  }
  async putPiece(jobId: string, name: string, bytes: Uint8Array) {
    await (await this.b()).put(piecePrefix(jobId) + name, bytes);
  }
  async getPiece(jobId: string, name: string) {
    const obj = await (await this.b()).get(piecePrefix(jobId) + name);
    return obj && new Uint8Array(await obj.arrayBuffer());
  }
  async listPieces(jobId: string) {
    const bucket = await this.b();
    const prefix = piecePrefix(jobId);
    const out: { name: string; size: number }[] = [];
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ prefix, cursor });
      out.push(...page.objects.map((o) => ({ name: o.key.slice(prefix.length), size: o.size })));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return out;
  }
  async deletePiece(jobId: string, name: string) {
    await (await this.b()).delete(piecePrefix(jobId) + name);
  }
  async deletePieces(jobId: string) {
    const names = (await this.listPieces(jobId)).map((p) => piecePrefix(jobId) + p.name);
    // R2 deletes at most 1,000 keys per call.
    for (let i = 0; i < names.length; i += 1000) await (await this.b()).delete(names.slice(i, i + 1000));
  }
  async delete(key: string) {
    await (await this.b()).delete(`episodes/${key}`);
  }
  async putLiveTurn(key: string, bytes: Buffer, contentType: string) {
    await (await this.b()).put(`live/${key}`, bytes, { httpMetadata: { contentType } });
  }
  getLiveTurn(key: string) {
    return this.load(`live/${key}`);
  }
  async putEpisodeArt(episodeId: string, bytes: Buffer, contentType: string) {
    await (await this.b()).put(`episode-art/${episodeId}`, bytes, { httpMetadata: { contentType } });
  }
  getEpisodeArt(episodeId: string) {
    return this.load(`episode-art/${episodeId}`);
  }
  async deleteEpisodeArt(episodeId: string) {
    await (await this.b()).delete(`episode-art/${episodeId}`);
  }
  url(key: string) {
    const base = process.env.S3_PUBLIC_BASE_URL;
    return base ? `${base.replace(/\/$/, "")}/episodes/${key}` : `/api/episodes/${key}/audio`;
  }
}

let provider: StorageProvider | undefined;
export function getStorage(): StorageProvider {
  if (!provider) {
    const kind = process.env.STORAGE_PROVIDER;
    provider = kind === "r2" ? new R2Storage() : kind === "s3" ? new S3Storage() : new DatabaseStorage();
  }
  return provider;
}
