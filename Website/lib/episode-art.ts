// Episode artwork: a picture for one episode, shown in the apps, on the
// website and as <itunes:image> on the episode's RSS item. Without one, the
// episode uses its show's cover. Pictures live in R2 at episode-art/<id>
// (lib/storage.ts) and are served from /episode-art/<id>.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isEpisodeId(id: string): boolean {
  return UUID_RE.test(id);
}

// The link an episode's image_url gets after an upload. The ?u= part changes
// on every upload so apps and feeds fetch the new picture.
export function episodeArtPath(episodeId: string, at: number = Date.now()): string {
  return `/episode-art/${episodeId}?u=${at.toString(36)}`;
}

export function isEpisodeArtPath(episodeId: string, raw: string | null | undefined): boolean {
  const prefix = `/episode-art/${episodeId}?u=`;
  return typeof raw === "string" && raw.startsWith(prefix) && /^[0-9a-z]+$/.test(raw.slice(prefix.length));
}

/** The episode's own picture, or null when it uses the show's cover. */
export function episodeArtwork(episode: { id: string; image_url?: string | null }): string | null {
  return isEpisodeArtPath(episode.id, episode.image_url) ? (episode.image_url as string) : null;
}
