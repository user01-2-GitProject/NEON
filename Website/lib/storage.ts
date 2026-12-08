import type { S3Client } from "@aws-sdk/client-s3";
import { sql } from "@/lib/db";

export interface StorageProvider {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ bytes: Buffer; contentType: string } | null>;
  delete(key: string): Promise<void>;
  url(key: string): string;
  putLiveTurn(key: string, bytes: Buffer, contentType: string): Promise<void>;
  getLiveTurn(key: string): Promise<{ bytes: Buffer; contentType: string } | null>;
}

export class DatabaseStorage implements StorageProvider {
  constructor(private readonly db: typeof sql = sql) {}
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
}

// The AWS SDK is only imported when STORAGE_PROVIDER=s3. Production runs on
// R2 through the Worker binding, so keeping it out of module scope saves the
// Worker from evaluating ~700 KB of SDK code it never uses.
const s3sdk = () => import("@aws-sdk/client-s3");
type S3Sender = Pick<S3Client, "send">;

export class S3Storage implements StorageProvider {
  private clientPromise?: Promise<S3Sender>;
  private readonly bucket = process.env.S3_BUCKET!;

  constructor(private readonly injected?: S3Sender) {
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

  url(key: string) {
    const base = process.env.S3_PUBLIC_BASE_URL;
    return base ? `${base.replace(/\/$/, "")}/${key}` : `/api/episodes/${key}/audio`;
  }
}

type R2Object = { arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } };
export type R2BucketLike = {
  put(key: string, value: ArrayBuffer | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<R2Object | null>;
  delete(key: string): Promise<void>;
};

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

  private async read(key: string) {
    const obj = await (await this.b()).get(key);
    if (!obj) return null;
    return { bytes: Buffer.from(await obj.arrayBuffer()), contentType: obj.httpMetadata?.contentType || "audio/mpeg" };
  }

  async put(key: string, bytes: Buffer, contentType: string) {
    await (await this.b()).put(`episodes/${key}`, bytes, { httpMetadata: { contentType } });
  }
  get(key: string) {
    return this.read(`episodes/${key}`);
  }
  async delete(key: string) {
    await (await this.b()).delete(`episodes/${key}`);
  }
  async putLiveTurn(key: string, bytes: Buffer, contentType: string) {
    await (await this.b()).put(`live/${key}`, bytes, { httpMetadata: { contentType } });
  }
  getLiveTurn(key: string) {
    return this.read(`live/${key}`);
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
