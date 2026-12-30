// Plays counted by NEON itself. NEON hosts every episode's mp3, so every app
// that plays an episode (the website player, Apple Podcasts, Spotify,
// Overcast, a browser on the listen page) fetches the audio from us. The
// audio route calls recordPlay() for the first bytes of each public fetch;
// one listener counts once per episode per day, the usual podcast-host rule.
// Apple's own embed player streams from us too, which is why its plays show
// up here and not in Apple Podcasts Connect.

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export type PlaySource = "website" | "apple" | "spotify" | "overcast" | "pocketcasts" | "youtube" | "embed" | "other";

export const PLAY_SOURCE_LABELS: Record<PlaySource, string> = {
  website: "NEON website",
  apple: "Apple Podcasts",
  spotify: "Spotify",
  overcast: "Overcast",
  pocketcasts: "Pocket Casts",
  youtube: "YouTube",
  embed: "Players on other websites",
  other: "Other apps",
};

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|curl|wget|python-requests|go-http-client|feedfetcher|headless/i;

/** Which app is fetching the audio, from its User-Agent, the page it was played on, and the NEON player's own tag. */
export function playSource(input: { userAgent: string; referer?: string | null; tag?: string | null; siteHost?: string | null }): PlaySource | null {
  const ua = input.userAgent || "";
  if (BOT.test(ua)) return null;
  if (input.tag === "web") return "website";
  // The player other sites show (lib/embed-page.ts). Which site isn't recorded.
  if (input.tag === "embed") return "embed";
  let refHost = "";
  try {
    refHost = input.referer ? new URL(input.referer).hostname : "";
  } catch {
    refHost = "";
  }
  if (/(^|\.)podcasts\.apple\.com$/.test(refHost)) return "apple";
  if (/(^|\.)spotify\.com$/.test(refHost)) return "spotify";
  if (/AppleCoreMedia|Podcasts\/|iTunes|\bwatchOS\b.*Podcasts/i.test(ua)) return "apple";
  if (/Spotify/i.test(ua)) return "spotify";
  if (/Overcast/i.test(ua)) return "overcast";
  if (/PocketCasts|Pocket Casts/i.test(ua)) return "pocketcasts";
  if (/YouTube|Google-Podcast/i.test(ua)) return "youtube";
  if (refHost && input.siteHost && refHost === input.siteHost) return "website";
  return "other";
}

/** True for the request that starts a listen: no Range, or a Range from byte 0. */
export function startsPlayback(range: string | null): boolean {
  if (!range) return true;
  return /^bytes=0-/.test(range.trim());
}

async function listenerHash(parts: string[]): Promise<string> {
  const bytes = new TextEncoder().encode(parts.join("|"));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Count one play. Never throws: a missing table or a slow write must not stop the audio. */
export async function recordPlay(db: SqlFn, req: Request, episodeId: string, now = new Date()): Promise<void> {
  try {
    const url = new URL(req.url);
    const source = playSource({
      userAgent: req.headers.get("user-agent") || "",
      referer: req.headers.get("referer"),
      tag: url.searchParams.get("src"),
      siteHost: url.hostname,
    });
    if (!source) return;
    const day = now.toISOString().slice(0, 10);
    const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
    const listener = await listenerHash([ip, req.headers.get("user-agent") || "", day, episodeId]);
    await db`
      insert or ignore into episode_plays (episode_id, day, listener, source)
      values (${episodeId}, ${day}, ${listener}, ${source})
    `;
  } catch {
    // Counting is best effort.
  }
}

export type PlayStats = { total: number; bySource: { source: PlaySource; label: string; plays: number }[] };

function toStats(rows: { source: string; plays: number | string }[]): PlayStats {
  const bySource = rows
    .map((row) => {
      const source = (row.source in PLAY_SOURCE_LABELS ? row.source : "other") as PlaySource;
      return { source, label: PLAY_SOURCE_LABELS[source], plays: Number(row.plays) || 0 };
    })
    .sort((a, b) => b.plays - a.plays);
  return { total: bySource.reduce((sum, row) => sum + row.plays, 0), bySource };
}

/** Plays for one episode, by app. Zero when the table isn't there yet. */
export async function episodePlayStats(db: SqlFn, episodeId: string): Promise<PlayStats> {
  try {
    return toStats((await db`
      select source, count(*) as plays from episode_plays where episode_id = ${episodeId} group by source
    `) as { source: string; plays: number }[]);
  } catch {
    return { total: 0, bySource: [] };
  }
}

/** Plays for every episode of a show, by app. */
export async function showPlayStats(db: SqlFn, showId: string): Promise<PlayStats> {
  try {
    return toStats((await db`
      select p.source, count(*) as plays
      from episode_plays p join episodes e on e.id = p.episode_id
      where e.show_id = ${showId}
      group by p.source
    `) as { source: string; plays: number }[]);
  } catch {
    return { total: 0, bySource: [] };
  }
}

export function playsLabel(total: number): string {
  return `${total.toLocaleString("en-US")} play${total === 1 ? "" : "s"}`;
}
