import { api, UnauthorizedError, type BrowseShow, type LiveSession } from "./api";
import { API_URL } from "./config";
import type { HomeRails } from "./home";

export type HomeData = {
  rails: HomeRails;
  /** Carries each show's rss_token and follow state, which the rails don't. */
  shows: BrowseShow[];
  live: LiveSession | null;
};

// One call returns both the shelves and the browse list.
export async function loadHome(token: string): Promise<HomeData> {
  const [res, sessions] = await Promise.all([
    fetch(`${API_URL}/api/browse?rails=1`, { headers: { Authorization: `Bearer ${token}` } }),
    // Home still works if live sessions can't be listed.
    api.listLiveSessions(token).catch((): LiveSession[] => []),
  ]);
  if (res.status === 401) throw new UnauthorizedError("Session expired");
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  const body = (await res.json()) as { shows: BrowseShow[]; rails?: HomeRails };
  if (!body.rails) throw new Error("This server doesn't send the home feed yet.");
  return { rails: body.rails, shows: body.shows, live: sessions.find((s) => s.status === "live") ?? null };
}
