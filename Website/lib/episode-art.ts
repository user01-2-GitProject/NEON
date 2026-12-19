const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isEpisodeId(id: string): boolean {
  return UUID_RE.test(id);
}

export function episodeArtPath(episodeId: string, version: string): string {
  return `/episode-art/${episodeId}?u=${version}`;
}

export function artworkVersion(url: string | null): string | undefined {
  return url?.match(/\?(?:u|episode)=([0-9a-f]{32})$/)?.[1];
}

export function isEpisodeArtPath(episodeId: string, raw: string | null | undefined): boolean {
  const prefix = `/episode-art/${episodeId}?u=`;
  return typeof raw === "string" && raw.startsWith(prefix) && /^[0-9a-z]+$/.test(raw.slice(prefix.length));
}

/** The episode's own picture, or null when it uses the show's cover. */
export function episodeArtwork(episode: { id: string; image_url?: string | null }): string | null {
  return isEpisodeArtPath(episode.id, episode.image_url) ? (episode.image_url as string) : null;
}
