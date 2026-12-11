import { API_URL } from "./config";
import { DemoHttpError, demoRequest, isDemoToken } from "./demo";
import type { ShowSpec } from "./show-settings";

export type BrowseShow = {
  id: string;
  title: string;
  description: string | null;
  rss_token: string;
  published_count: number;
  latest_at: string | null;
  following: boolean;
  image_url?: string | null;
  // Optional: servers before the NEON-official badge don't send it.
  is_official?: boolean;
};

export type ShowSummary = Pick<BrowseShow, "id" | "title" | "description" | "rss_token" | "image_url" | "is_official">;

export type ViewAs = "admin" | "free" | "subscriber";
export type Me = { id: string; email: string; role: string; realRole?: string; viewAs?: ViewAs; plan?: string };

export type FeedEpisode = {
  id: string;
  title: string;
  published_at: string | null;
  show_id: string;
  show_title: string;
  rss_token: string;
  audio_url: string | null;
  // Show artwork (lock-screen art). Optional: older servers and episodes saved
  // in the downloads index before this field existed don't carry it.
  show_image_url?: string | null;
  // Optional for the same reason: older servers and saved downloads lack it.
  show_is_official?: boolean;
  // The episode's own picture; null or missing means it uses the show's.
  image_url?: string | null;
};

/** The picture to show for an episode: its own art, else its show's cover. */
export function episodeArtUrl(ep: Pick<FeedEpisode, "image_url" | "show_image_url">): string | null {
  return ep.image_url || ep.show_image_url || null;
}

// Live API shapes mirror lib/live.ts on the server (snake_case on the wire).
export type LiveSession = {
  id: string;
  show_id: string | null;
  title: string;
  status: "scheduled" | "live" | "ended";
  max_participants: number;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  /** The always-on NEON Live channel. Older servers don't send it. */
  is_channel?: boolean;
};

/** A canned station ID or show promo, played while the next host line is voiced. */
export type LiveBumper = { id: string; text: string; audio_url: string };

/** The NEON Live channel summary (GET /api/live/channel; the app only needs these fields). */
export type LiveChannel = {
  session_id: string;
  mode: "warming" | "live" | "episodes" | "off";
  viewers: number;
  genre_label: string;
};

export type LiveParticipant = {
  id: string;
  display_name: string;
  kind: "human" | "agent";
  role: "host" | "guest" | "listener";
  muted: boolean;
  away: boolean;
};

export type LiveTurn = {
  /** Optional: servers before live voice don't send these three. */
  id?: string;
  audio_status?: "none" | "pending" | "ready" | "failed";
  audio_url?: string | null;
  seq: number;
  kind: "speech" | "chat" | "system";
  text: string;
  created_at: string;
  participant: { id: string; display_name: string; kind: "human" | "agent"; role: "host" | "guest" | "listener" };
};

export type LivePostKind = "speech" | "chat";

export class UnauthorizedError extends Error {}

/** Calls the NEON API with the stored token. Preview-mode tokens never leave the device. */
export async function apiRequest<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  if (isDemoToken(token)) {
    try {
      return demoRequest(path, { method: init.method, body: init.body }) as T;
    } catch (e) {
      if (e instanceof DemoHttpError && e.status === 401) throw new UnauthorizedError(e.message);
      throw e;
    }
  }
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
  if (res.status === 401) throw new UnauthorizedError("Session expired");
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export function absoluteUrl(pathOrUrl: string): string {
  // Any URL with a scheme (https:, file:, asset:, data:) is already absolute.
  return /^[a-z][a-z0-9+.-]*:/i.test(pathOrUrl) ? pathOrUrl : `${API_URL}${pathOrUrl}`;
}

export const api = {
  browse: (token: string) => apiRequest<{ shows: BrowseShow[] }>(token, "/api/browse").then((r) => r.shows),
  shows: (token: string) => apiRequest<{ shows: ShowSummary[] }>(token, "/api/shows").then((r) => r.shows),
  me: (token: string) => apiRequest<{ user: Me }>(token, "/api/me").then((r) => r.user),
  following: (token: string) => apiRequest<{ episodes: FeedEpisode[] }>(token, "/api/following").then((r) => r.episodes),
  follow: (token: string, showId: string) =>
    apiRequest<{ ok: true }>(token, "/api/subscriptions", { method: "POST", body: JSON.stringify({ show_id: showId }) }),
  unfollow: (token: string, showId: string) =>
    apiRequest<{ ok: true }>(token, `/api/subscriptions/${encodeURIComponent(showId)}`, { method: "DELETE" }),

  // Live sessions. All calls reuse the app's per-user bearer token; joins and
  // turns are self-service, so the server derives the caller from the token.
  listLiveSessions: (token: string) =>
    apiRequest<{ sessions: LiveSession[] }>(token, "/api/live/sessions").then((r) => r.sessions),
  getLiveSession: (token: string, sessionId: string) =>
    apiRequest<{ session: LiveSession; participants: LiveParticipant[] }>(
      token,
      `/api/live/${encodeURIComponent(sessionId)}`,
    ),
  joinLive: (token: string, sessionId: string, displayName: string) =>
    apiRequest<{ participant: LiveParticipant }>(token, `/api/live/${encodeURIComponent(sessionId)}/join`, {
      method: "POST",
      body: JSON.stringify({ display_name: displayName }),
    }).then((r) => r.participant),
  leaveLive: (token: string, sessionId: string) =>
    apiRequest<{ ok: true }>(token, `/api/live/${encodeURIComponent(sessionId)}/leave`, { method: "POST" }),
  getTurns: (token: string, sessionId: string, after: number) =>
    apiRequest<{ turns: LiveTurn[] }>(
      token,
      `/api/live/${encodeURIComponent(sessionId)}/turns?after=${encodeURIComponent(String(after))}`,
    ).then((r) => r.turns),
  postTurn: (token: string, sessionId: string, kind: LivePostKind, text: string) =>
    apiRequest<{ seq: number }>(token, `/api/live/${encodeURIComponent(sessionId)}/turns`, {
      method: "POST",
      body: JSON.stringify({ kind, text }),
    }).then((r) => r.seq),
  // NEON Live channel: the session the server never lists, plus its "someone
  // is listening" heartbeat, which wakes the hosts and returns filler clips.
  getChannel: (token: string) => apiRequest<LiveChannel>(token, "/api/live/channel"),
  channelHeartbeat: (token: string, viewerId: string) =>
    apiRequest<{ ok: true; session_id?: string; bumpers?: LiveBumper[] }>(token, "/api/live/channel/heartbeat", {
      method: "POST",
      body: JSON.stringify({ viewer_id: viewerId }),
    }),
  heartbeatLive: (token: string, sessionId: string) =>
    apiRequest<{ ok: true; away_after_seconds: number }>(
      token,
      `/api/live/${encodeURIComponent(sessionId)}/heartbeat`,
      { method: "POST" },
    ),
};

export type ShowDetail = {
  show: { id: string; title: string; description: string | null; rss_token: string; image_url?: string | null; is_official?: boolean };
  episodes: FeedEpisode[];
};

// --- Show creator (Website: /api/shows/spec, /api/me/shows, runs, audio) ---

export type MyShow = {
  id: string;
  title: string;
  description: string | null;
  image_url: string | null;
  rss_token: string;
  cadence: string;
  schedule_time: string;
  timezone: string;
  next_run_at: string | null;
  latest_episode: { id: string; title: string; published_at: string | null; audio_url: string | null; image_url?: string | null } | null;
  latest_run: { id: string; status: string; episode_id: string | null; error: string | null; started_at: string } | null;
};

/**
 * POSTs a picture as multipart form data (field "file"); answers the new
 * image_url. Multipart, so it can't go through apiRequest's JSON headers.
 * Preview mode keeps the picture on the device.
 */
async function uploadPicture(token: string, path: string, fileUri: string): Promise<string | null> {
  if (isDemoToken(token)) return fileUri;
  const form = new FormData();
  if (/^(blob|data):/.test(fileUri)) {
    // Web: the picker hands back a blob/data URL.
    form.append("file", await (await fetch(fileUri)).blob(), "picture.jpg");
  } else {
    // Native: React Native's FormData reads the file from its uri.
    form.append("file", { uri: fileUri, name: "picture.jpg", type: "image/jpeg" } as unknown as Blob);
  }
  const res = await fetch(`${API_URL}${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
  if (res.status === 401) throw new UnauthorizedError("Session expired");
  const body = (await res.json().catch(() => null)) as { image_url?: string | null; error?: string } | null;
  if (!res.ok) throw new Error(body?.error ?? `Upload failed (${res.status})`);
  return body?.image_url ?? null;
}

/** A show's cloned voice: a host reading in a real person's own voice. */
export type CloneVoice = { id: string; voice: string; name: string };

export const creatorApi = {
  myShows: (token: string) =>
    apiRequest<{ shows: MyShow[]; show_limit: number | null }>(token, "/api/me/shows"),
  usage: (token: string) =>
    apiRequest<{ episodes_today: number; episode_limit: number | null; role: string }>(token, "/api/me/usage"),
  createShow: (token: string, spec: unknown) =>
    apiRequest<{ show: { id: string; title: string } }>(token, "/api/shows/spec", {
      method: "POST",
      body: JSON.stringify({ spec }),
    }).then((r) => r.show),
  generate: (token: string, showId: string) =>
    apiRequest<{ runId: string; already?: boolean }>(token, `/api/shows/${encodeURIComponent(showId)}/generate`, { method: "POST" }),
  run: (token: string, runId: string) =>
    apiRequest<{ status: string; error: string | null; episodeId: string | null }>(token, `/api/runs/${encodeURIComponent(runId)}`),
  /** One chunk of audio; true when the episode is recorded and published. */
  audio: (token: string, episodeId: string, runId: string) =>
    apiRequest<{ complete: boolean }>(token, `/api/episodes/${encodeURIComponent(episodeId)}/audio`, {
      method: "POST",
      body: JSON.stringify({ runId }),
    }).then((r) => r.complete),
  /** Upload a picture for one episode (a square JPEG made by lib/pick-art.ts). */
  episodeArt: (token: string, episodeId: string, fileUri: string) =>
    uploadPicture(token, `/api/episodes/${encodeURIComponent(episodeId)}/artwork`, fileUri),
  /** Go back to the show's cover for this episode. */
  removeEpisodeArt: (token: string, episodeId: string) =>
    isDemoToken(token)
      ? Promise.resolve(null)
      : apiRequest<{ image_url: null }>(token, `/api/episodes/${encodeURIComponent(episodeId)}/artwork`, { method: "DELETE" }).then(() => null),
  /** The show's own cloned voices (set up on the website), for the host voice picker. */
  voices: (token: string, showId: string) =>
    apiRequest<{ voices: CloneVoice[] }>(token, `/api/shows/${encodeURIComponent(showId)}/voices`).then((r) => r.voices ?? []),
  /** A show's full setup, for show settings. */
  spec: (token: string, showId: string) =>
    apiRequest<{ spec: ShowSpec }>(token, `/api/shows/${encodeURIComponent(showId)}/spec?format=json`).then((r) => r.spec),
  saveSpec: (token: string, showId: string, spec: ShowSpec) =>
    apiRequest<{ show: { id: string; title: string } }>(token, `/api/shows/${encodeURIComponent(showId)}/spec`, {
      method: "PUT",
      body: JSON.stringify({ spec }),
    }),
  /** Upload the show's own cover (same rules as episode art). */
  showCover: (token: string, showId: string, fileUri: string) =>
    uploadPicture(token, `/api/shows/${encodeURIComponent(showId)}/artwork`, fileUri),
  /** Back to the free cover made from the show's name. */
  removeShowCover: (token: string, showId: string) =>
    isDemoToken(token)
      ? Promise.resolve(null)
      : apiRequest<{ image_url: null }>(token, `/api/shows/${encodeURIComponent(showId)}/artwork`, { method: "DELETE" }).then(() => null),
  cancel: (token: string, runId: string) =>
    apiRequest<{ status: string; cancelled: boolean }>(token, `/api/runs/${encodeURIComponent(runId)}/cancel`, { method: "POST" }),
};

export const showByToken = (token: string, rssToken: string) =>
  apiRequest<ShowDetail>(token, `/api/browse/${encodeURIComponent(rssToken)}`);
