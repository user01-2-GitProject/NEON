// Cloudflare Worker entry: OpenNext's fetch handler plus the scheduled
// (cron) and queue handlers. Both replay work through the app's own routes
// with CRON_SECRET, so the logic stays in Next route handlers.
// @ts-expect-error built by `opennextjs-cloudflare build`
import { default as handler } from "./.open-next/worker.js";
import { Container } from "@cloudflare/containers";
import * as Sentry from "@sentry/cloudflare";
import { DATED_COVERS_DUE_SQL } from "./lib/dated-cover";
import { artworkVersion, isEpisodeId } from "./lib/episode-art";
import { PUBLISH_DUE_SQL } from "./lib/publish-due";
import { FREE_QUEUE_DUE_SQL } from "./lib/free-queue-due";
import { MACHINE_JOBS_DUE_SQL } from "./lib/machine-jobs-due";
import { CHECKOUT_CHECK_DUE_SQL } from "./lib/checkout-check-due";
import { LIVE_END_DUE_SQL, LIVE_START_DUE_SQL } from "./lib/live-due";

// ffmpeg sidecar (containers/audio); sleeps when idle.
export class AudioTools extends Container {
  defaultPort = 8080;
  sleepAfter = "5m";
}

// Cloned voices: Chatterbox on CPU (containers/voice). Model load takes a
// while, so it stays up 10 idle minutes between passages of an episode.
export class VoiceClone extends Container {
  defaultPort = 8080;
  sleepAfter = "10m";

  // The image is big (torch + model), so a cold start needs longer than the
  // library's default 20 s to open its port.
  override async fetch(request: Request): Promise<Response> {
    if (!this.ctx.container?.running) {
      await this.startAndWaitForPorts(this.defaultPort, { portReadyTimeoutMS: 180_000, instanceGetTimeoutMS: 60_000 });
    }
    return this.containerFetch(request);
  }
}

type Env = {
  CRON_SECRET?: string;
  NEXT_PUBLIC_SENTRY_DSN?: string;
  DB: D1Database;
  BACKUPS: R2Bucket;
  AUDIO: R2Bucket;
};

const TABLES = [
  "users", "api_tokens", "shows", "show_briefings", "show_pronunciations", "episodes", "runs",
  "subscriptions", "push_tokens", "app_settings", "live_sessions", "live_participants", "live_turns",
  "live_channel_state", "live_chat_messages", "live_chat_mutes", "live_studio", "play_subscriptions", "stripe_customers", "stripe_subscriptions", "voice_clones", "moderation_actions", "llm_calls", "email_list",
  "forum_threads", "forum_replies", "live_replays", "clips", "generation_charges", "voice_credit", "machines", "station_items", "station_words",
  // Who gave their voice and what they signed. Never the sound: that is only in AUDIO.
  "voice_donations", "donation_agreements", "donation_reports", "donation_wipes",
];

function internal(env: Env, path: string, init: RequestInit = {}) {
  return new Request(`https://internal.neon${path}`, {
    ...init,
    headers: { authorization: `Bearer ${env.CRON_SECRET}`, "content-type": "application/json", ...(init.headers || {}) },
  });
}

// Nightly copy of every table (binary audio/art tables are skipped; that
// audio lives in R2 already) as JSON lines under backups/YYYY-MM-DD/.
async function backup(env: Env) {
  const day = new Date().toISOString().slice(0, 10);
  for (const table of TABLES) {
    // Members' own voice keys stay out: a key someone deletes has to be gone.
    const only = table === "app_settings" ? " where not (key glob 'voice_openai:*' or key glob 'voice_assemblyai:*' or key glob 'voice_elevenlabs:*' or key glob 'fish_api_key:*')" : "";
    const { results } = await env.DB.prepare(`select * from ${table}${only}`).all();
    const body = results.map((r) => JSON.stringify(r)).join("\n");
    await env.BACKUPS.put(`backups/${day}/${table}.jsonl`, body, { httpMetadata: { contentType: "application/x-ndjson" } });
  }
}

async function pruneEpisodeArt(env: Env, now: number) {
  const cutoff = now - 7 * 86400000;
  const prefix = "episode-art/";
  const manifest = "maintenance/unused-episode-art.json";
  const previous = await env.BACKUPS.get(manifest);
  const pending = previous ? await previous.json<Record<string, { since: number; version: string }>>() : {};
  const next: typeof pending = {};
  const { results } = await env.DB.prepare(`
    select id, image_url as url from episodes
    union all select null as id, default_episode_art_url as url from shows where default_episode_art_url is not null
  `).all<{ id: string | null; url: string | null }>();
  const retained = new Set<string>();
  for (const { id, url } of results) {
    const version = artworkVersion(url);
    if (version) retained.add(version);
    else if (id && url) retained.add(id);
  }

  let cursor: string | undefined;
  do {
    const page = await env.AUDIO.list({ prefix, cursor });
    const expired: string[] = [];
    for (const { key, version, uploaded } of page.objects) {
      if (!key.startsWith(prefix)) continue;
      const name = key.slice(prefix.length);
      if ((!isEpisodeId(name) && !/^[0-9a-f]{32}$/.test(name)) || retained.has(name)) continue;
      const prior = pending[key];
      if (prior?.version === version && prior.since <= cutoff && uploaded.getTime() <= cutoff) {
        expired.push(key);
      } else {
        next[key] = prior?.version === version ? prior : { since: now, version };
      }
    }
    if (expired.length) await env.AUDIO.delete(expired);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  await env.BACKUPS.put(manifest, JSON.stringify(next));
}

// Pieces of recordings that were never finished (lib/episode-pieces.ts).
async function pruneEpisodePieces(env: Env, now: number) {
  let cursor: string | undefined;
  do {
    const page = await env.AUDIO.list({ prefix: "episode-pieces/", cursor });
    const old = page.objects.filter((o) => o.uploaded.getTime() < now - 7 * 86400000).map((o) => o.key);
    if (old.length) await env.AUDIO.delete(old);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

const app = {
  fetch: handler.fetch,

  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (event.cron === "0 4 * * *") {
      await backup(env);
      await pruneEpisodeArt(env, event.scheduledTime);
      await pruneEpisodePieces(env, event.scheduledTime);
      return;
    }
    // Every minute: episodes made ahead come out exactly at their slot, and
    // scheduled lives start and end on time.
    if (event.cron === "* * * * *") {
      await env.DB.prepare(PUBLISH_DUE_SQL).all();
      // Scheduled lives go on air at their time and end when their length is up.
      await env.DB.prepare(LIVE_END_DUE_SQL).all();
      await env.DB.prepare(LIVE_START_DUE_SQL).all();
      // Members' free episodes waiting in line (lib/free-queue.ts). A problem
      // here must never hold up what airs on the minute.
      try {
        const waiting = await env.DB.prepare(FREE_QUEUE_DUE_SQL).all();
        if (waiting.results.length) {
          const res = await handler.fetch(internal(env, "/api/cron/free-queue", { method: "POST" }), env, ctx);
          if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
        }
      } catch (err) {
        console.error(`[free-queue] ${err instanceof Error ? err.message : String(err)}`);
        if (new Date(event.scheduledTime).getUTCMinutes() === 0) Sentry.captureException(err);
      }
      // Recordings waiting for NEON's own machines (lib/machine-jobs.ts).
      try {
        const inLine = await env.DB.prepare(MACHINE_JOBS_DUE_SQL).all();
        if (inLine.results.length) {
          const res = await handler.fetch(internal(env, "/api/cron/machine-jobs", { method: "POST" }), env, ctx);
          if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
        }
      } catch (err) {
        console.error(`[machines] ${err instanceof Error ? err.message : String(err)}`);
        if (new Date(event.scheduledTime).getUTCMinutes() === 0) Sentry.captureException(err);
      }
      // Someone asked whether the checkout opens (lib/checkout-check.ts).
      try {
        const asked = await env.DB.prepare(CHECKOUT_CHECK_DUE_SQL).all();
        if (asked.results.length) {
          const res = await handler.fetch(internal(env, "/api/cron/checkout-check", { method: "POST" }), env, ctx);
          if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
        }
      } catch (err) {
        console.error(`[checkout check] ${err instanceof Error ? err.message : String(err)}`);
      }
      // Shows with dated covers: stamp the ones made ahead before they air.
      const { results } = await env.DB.prepare(DATED_COVERS_DUE_SQL).all();
      if (!results.length) return;
      const res = await handler.fetch(internal(env, "/api/cron/dated-covers", { method: "POST" }), env, ctx);
      // Tried again every minute, but reported once an hour at most.
      if (!res.ok && new Date(event.scheduledTime).getUTCMinutes() === 0) throw new Error(`dated covers failed: ${res.status} ${await res.text()}`);
      return;
    }
    const res = await handler.fetch(internal(env, "/api/cron/dispatch"), env, ctx);
    if (!res.ok) throw new Error(`dispatch failed: ${res.status} ${await res.text()}`);
  },

  async queue(batch: MessageBatch<unknown>, env: Env, ctx: ExecutionContext) {
    for (const msg of batch.messages) {
      const res = await handler.fetch(internal(env, "/api/cron/job", { method: "POST", body: JSON.stringify(msg.body) }), env, ctx);
      if (res.ok) msg.ack();
      else msg.retry();
    }
  },
} satisfies ExportedHandler<Env>;

// Server errors go to Sentry when a DSN is set (errors only, like before).
// Route handlers that catch their own errors report through
// globalThis.__neonCaptureException (sentry.server.config.ts).
export default Sentry.withSentry(
  (env: Env) => {
    (globalThis as { __neonCaptureException?: typeof Sentry.captureException }).__neonCaptureException = Sentry.captureException;
    return { dsn: env.NEXT_PUBLIC_SENTRY_DSN, enabled: Boolean(env.NEXT_PUBLIC_SENTRY_DSN), tracesSampleRate: 0 };
  },
  app,
);

// Durable Object classes OpenNext may export.
// @ts-expect-error built by `opennextjs-cloudflare build`
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
