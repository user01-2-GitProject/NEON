import type { FeedEpisode } from "./api";
import { API_URL } from "./config";

export type QueuedEpisode = FeedEpisode & { seconds?: number | null };

/** The website's answer (Website/app/api/episodes/[id]/queue). */
type Track = { id: string; title: string; showTitle: string; src: string; art: string; seconds?: number | null };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The rest of the show after this episode, newest first. Empty offline, in
 * preview mode, and for an episode only its maker can hear. */
export async function fetchUpNext(episode: FeedEpisode): Promise<QueuedEpisode[]> {
  if (!UUID.test(episode.id)) return [];
  try {
    const res = await fetch(`${API_URL}/api/episodes/${episode.id}/queue`);
    if (!res.ok) return [];
    const { episodes } = (await res.json()) as { episodes: Track[] };
    return episodes.map((track) => ({
      id: track.id,
      title: track.title,
      published_at: null,
      show_id: episode.show_id,
      show_title: track.showTitle,
      show_is_official: episode.show_is_official,
      rss_token: episode.rss_token,
      audio_url: track.src,
      image_url: track.art,
      show_image_url: episode.show_image_url,
      seconds: track.seconds,
    }));
  } catch {
    return [];
  }
}
