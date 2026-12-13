// Rate limiting that works on Cloudflare Workers.
//
// Production uses Workers Rate Limiting bindings (the `ratelimits` block in
// wrangler.jsonc). The counters live in Cloudflare, not in one isolate's memory,
// so they hold across requests, isolates and deploys. They are counted per
// Cloudflare location and are eventually consistent, which is fine for slowing
// down sign-in guessing; the hard caps (code attempts, codes per hour) are
// counted in D1 by the routes themselves.
//
// When the binding is missing (next dev without wrangler, tests, scripts), we
// fall back to an in-memory fixed window so local behaviour matches.

export interface RateLimitResult {
  ok: boolean;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  hit(key: string): RateLimitResult;
  size(): number;
}

export function createRateLimiter(opts: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
  now?: () => number;
}): RateLimiter {
  const { limit, windowMs, maxKeys = 10_000, now = Date.now } = opts;
  // Map keeps insertion order, so the first key is the least recently touched.
  const windows = new Map<string, { start: number; count: number }>();

  return {
    hit(key) {
      const t = now();
      let w = windows.get(key);
      if (!w || t - w.start >= windowMs) w = { start: t, count: 0 };
      windows.delete(key);
      windows.set(key, w);
      while (windows.size > maxKeys) {
        const oldest = windows.keys().next().value as string;
        windows.delete(oldest);
      }
      w.count += 1;
      if (w.count > limit) {
        return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((w.start + windowMs - t) / 1000)) };
      }
      return { ok: true, retryAfterSeconds: 0 };
    },
    size: () => windows.size,
  };
}

/** The shape of a Workers Rate Limiting binding. */
export type RateLimitBinding = { limit(opts: { key: string }): Promise<{ success: boolean }> };

/** Bindings declared in wrangler.jsonc. Keep limits here in sync with the config. */
export const LIMITS = {
  // Sign-in attempts per IP per route: Google token exchange, email code
  // request/verify, browser-connect code exchange.
  AUTH_RATE_LIMIT: { limit: 10, periodSeconds: 60 },
  // Sign-in emails per address (stops someone flooding one inbox).
  EMAIL_RATE_LIMIT: { limit: 3, periodSeconds: 60 },
  // Public /live "I'm watching" pings per IP.
  HEARTBEAT_RATE_LIMIT: { limit: 12, periodSeconds: 60 },
  COVER_ART_RATE_LIMIT: { limit: 2, periodSeconds: 60 },
} as const;

export type LimitName = keyof typeof LIMITS;

export interface AsyncRateLimiter {
  hit(key: string): Promise<RateLimitResult>;
}

async function cloudflareBinding(name: string): Promise<RateLimitBinding | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const binding = (env as Record<string, unknown>)[name] as RateLimitBinding | undefined;
    return binding && typeof binding.limit === "function" ? binding : null;
  } catch {
    return null; // not running on Workers
  }
}

export function createLimiter(
  name: LimitName,
  opts: { getBinding?: (name: string) => Promise<RateLimitBinding | null>; now?: () => number } = {},
): AsyncRateLimiter {
  const { limit, periodSeconds } = LIMITS[name];
  const getBinding = opts.getBinding ?? cloudflareBinding;
  const local = createRateLimiter({ limit, windowMs: periodSeconds * 1000, now: opts.now });
  return {
    async hit(key) {
      const binding = await getBinding(name);
      if (!binding) return local.hit(key);
      try {
        const { success } = await binding.limit({ key });
        return success ? { ok: true, retryAfterSeconds: 0 } : { ok: false, retryAfterSeconds: periodSeconds };
      } catch {
        // If Cloudflare's limiter is unreachable, keep the local window rather than fail open.
        return local.hit(key);
      }
    },
  };
}

// The caller's IP. On Cloudflare, CF-Connecting-IP is set by the edge and can't
// be forged by the client; X-Forwarded-For can (a client may send its own), so
// it's only a fallback for local dev and other hosts.
export function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export function tooManyResponseInit(retryAfterSeconds: number): ResponseInit {
  return { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(retryAfterSeconds) } };
}
