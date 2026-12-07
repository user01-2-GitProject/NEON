import { api, apiRequest, type BrowseShow, type LiveSession } from "./api";
import type { HomeRails } from "./home";

export type HomeData = {
  rails: HomeRails;
  /** Carries each show's rss_token and follow state, which the rails don't. */
  shows: BrowseShow[];
  live: LiveSession | null;
};

// One call returns both the shelves and the browse list.
export async function loadHome(token: string): Promise<HomeData> {
  const [body, sessions] = await Promise.all([
    apiRequest<{ shows: BrowseShow[]; rails?: HomeRails }>(token, "/api/browse?rails=1"),
    // Home still works if live sessions can't be listed.
    api.listLiveSessions(token).catch((): LiveSession[] => []),
  ]);
  if (!body.rails) throw new Error("This server doesn't send the home feed yet.");
  return { rails: body.rails, shows: body.shows, live: sessions.find((s) => s.status === "live") ?? null };
}
