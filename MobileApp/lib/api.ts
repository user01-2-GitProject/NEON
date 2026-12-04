import { API_URL } from "./config";
import type {
  BrowseShow as SharedBrowseShow,
  ShowSummary as SharedShowSummary,
  FeedEpisode as SharedFeedEpisode,
  LiveSession as SharedLiveSession,
  LiveParticipant as SharedLiveParticipant,
  LiveTurn as SharedLiveTurn,
  LivePostKind as SharedLivePostKind,
  ShowDetail as SharedShowDetail,
} from "../../shared/api-types";

export type BrowseShow = SharedBrowseShow;
export type ShowSummary = SharedShowSummary;
export type FeedEpisode = SharedFeedEpisode;
export type LiveSession = SharedLiveSession;
export type LiveParticipant = SharedLiveParticipant;
export type LiveTurn = SharedLiveTurn;
export type LivePostKind = SharedLivePostKind;

export type ViewAs = "admin" | "free" | "subscriber";
export type Me = { id: string; email: string; role: string; realRole?: string; viewAs?: ViewAs; plan?: string };

export class UnauthorizedError extends Error {}

async function request<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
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
  return /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${API_URL}${pathOrUrl}`;
}

export const api = {
  browse: (token: string) => request<{ shows: BrowseShow[] }>(token, "/api/browse").then((r) => r.shows),
  shows: (token: string) => request<{ shows: ShowSummary[] }>(token, "/api/shows").then((r) => r.shows),
  me: (token: string) => request<{ user: Me }>(token, "/api/me").then((r) => r.user),
  following: (token: string) => request<{ episodes: FeedEpisode[] }>(token, "/api/following").then((r) => r.episodes),
  follow: (token: string, showId: string) =>
    request<{ ok: true }>(token, "/api/subscriptions", { method: "POST", body: JSON.stringify({ show_id: showId }) }),
  unfollow: (token: string, showId: string) =>
    request<{ ok: true }>(token, `/api/subscriptions/${encodeURIComponent(showId)}`, { method: "DELETE" }),

  // Live sessions. All calls reuse the app's per-user bearer token; joins and
  // turns are self-service, so the server derives the caller from the token.
  listLiveSessions: (token: string) =>
    request<{ sessions: LiveSession[] }>(token, "/api/live/sessions").then((r) => r.sessions),
  getLiveSession: (token: string, sessionId: string) =>
    request<{ session: LiveSession; participants: LiveParticipant[] }>(
      token,
      `/api/live/${encodeURIComponent(sessionId)}`,
    ),
  joinLive: (token: string, sessionId: string, displayName: string) =>
    request<{ participant: LiveParticipant }>(token, `/api/live/${encodeURIComponent(sessionId)}/join`, {
      method: "POST",
      body: JSON.stringify({ display_name: displayName }),
    }).then((r) => r.participant),
  leaveLive: (token: string, sessionId: string) =>
    request<{ ok: true }>(token, `/api/live/${encodeURIComponent(sessionId)}/leave`, { method: "POST" }),
  getTurns: (token: string, sessionId: string, after: number) =>
    request<{ turns: LiveTurn[] }>(
      token,
      `/api/live/${encodeURIComponent(sessionId)}/turns?after=${encodeURIComponent(String(after))}`,
    ).then((r) => r.turns),
  postTurn: (token: string, sessionId: string, kind: LivePostKind, text: string) =>
    request<{ seq: number }>(token, `/api/live/${encodeURIComponent(sessionId)}/turns`, {
      method: "POST",
      body: JSON.stringify({ kind, text }),
    }).then((r) => r.seq),
  heartbeatLive: (token: string, sessionId: string) =>
    request<{ ok: true; away_after_seconds: number }>(
      token,
      `/api/live/${encodeURIComponent(sessionId)}/heartbeat`,
      { method: "POST" },
    ),
};

export type ShowDetail = SharedShowDetail;

export const showByToken = (token: string, rssToken: string) =>
  request<ShowDetail>(token, `/api/browse/${encodeURIComponent(rssToken)}`);
