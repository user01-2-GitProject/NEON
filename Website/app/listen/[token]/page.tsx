import OfficialBadge from "@/components/OfficialBadge";
import Link from "next/link";
import type { Metadata } from "next";
import { cache } from "react";
import { artworkPath } from "@/lib/cover";
import { notFound } from "next/navigation";
import EpisodePlayer from "@/components/EpisodePlayer";
import { episodeArtwork } from "@/lib/episode-art";
import "../../episodes/[id]/episode-player.css";
import ShowPlatformLinks from "@/components/ShowPlatformLinks";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format-date";
import { playerLink, shareArtPath } from "@/lib/share-links";
import { showVersion } from "@/lib/sharing";
import type { Show, Episode } from "@/lib/types";
import { resolvedPublicFeedPath } from "@/lib/show-slug";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ token: string }> };

// The app stores audio as a path to its own stream route. That route is public
// only when the show's rss_token is supplied (the same capability /feed uses),
// so attach it to the player and download links. External/absolute URLs from a
// future CDN are left untouched.
function publicAudioUrl(audioUrl: string | null, token: string): string | null {
  if (!audioUrl) return null;
  try {
    const url = new URL(audioUrl, "http://listen.local");
    if (!/^\/api\/episodes\/[^/]+\/audio$/.test(url.pathname)) return audioUrl;
    url.searchParams.set("feed", token);
    return audioUrl.startsWith("/") ? `${url.pathname}${url.search}` : url.href;
  } catch {
    return audioUrl;
  }
}

function withDownload(src: string): string {
  return `${src}${src.includes("?") ? "&" : "?"}download=1`;
}

function formatDuration(seconds: number | null): string | null {
  if (seconds == null || seconds < 0) return null;
  const mins = Math.floor(seconds / 60);
  const secs = String(seconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

// `sql` is Neon's serverless HTTP driver: every query is its own HTTPS
// round-trip, so sequential awaits serialize full round-trips. The show row
// is read twice per load — once here for metadata, once for the page — and
// raw `sql` calls are NOT deduped the way `fetch` is, so share the row
// through React cache(): one round-trip per request, not two. (Same pattern
// as the show page, Website/app/shows/[id]/page.tsx.)
const getShow = cache(async (token: string): Promise<Show | undefined> => {
  const rows = (await sql`select * from shows where rss_token = ${token} and is_active limit 1`) as Show[];
  return rows[0];
});

// Link previews (iMessage, WhatsApp, etc.): the show's title and clean artwork.
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { token } = await params;
  const show = await getShow(token);
  if (!show) return {};
  const version = showVersion({ show_id: show.id, show_title: show.title, show_image_url: show.image_url });
  const card = { url: shareArtPath("show", show.id, "card", version), width: 1200, height: 630, alt: `${show.title} artwork` };
  const title = `${show.title} on NEON`;
  const description = show.description ?? "Listen on NEON";
  return {
    title,
    description,
    alternates: { canonical: `/shows/${show.id}`, types: playerLink("show", show.id) },
    robots: { index: false },
    openGraph: { title, description, type: "website", siteName: "NEON", images: [card] },
    twitter: { card: "summary_large_image", title, description, images: [card] },
  };
}

export default async function ListenPage({ params }: Params) {
  const { token } = await params;

  const show = await getShow(token);
  if (!show) notFound();

  const [episodes, feedPath] = await Promise.all([
    sql`
      select * from episodes
      where show_id = ${show.id} and status = 'published'
      order by published_at desc nulls last, created_at desc
    ` as Promise<Episode[]>,
    resolvedPublicFeedPath(sql, show),
  ]);

  return (
    <>
      <header className="topbar">
        <h1>
          <span className="brand">NEON</span> Podcasts
        </h1>
        <Link href={feedPath} className="btn secondary">
          RSS feed
        </Link>
      </header>

      <div className="container">
        <div className="panel">
          <img className="show-art" src={artworkPath(show)} alt={`${show.title} artwork`} />
          <h2>{show.is_official ? <OfficialBadge /> : null}{show.title}</h2>
          <p className="muted" style={{ whiteSpace: "pre-wrap" }}>
            {show.description || "No description."}
          </p>
          <ShowPlatformLinks apple={show.apple_podcasts_url} spotify={show.spotify_url} />
        </div>

        <div className="panel">
          <h2>Episodes</h2>
          {episodes.length === 0 ? (
            <p className="muted">No published episodes yet.</p>
          ) : (
            episodes.map((episode) => {
              const src = publicAudioUrl(episode.audio_url, token);
              const duration = formatDuration(episode.duration_seconds);
              return (
                <article className="panel" key={episode.id}>
                  {src ? (
                    <EpisodePlayer
                      id={episode.id}
                      src={src}
                      title={episode.title}
                      episodeHref={`/episodes/${episode.id}`}
                      showTitle={show.title}
                      official={show.is_official}
                      showHref={`/shows/${show.id}`}
                      artUrl={episodeArtwork(episode) ?? show.default_episode_art_url ?? null}
                      showArt={artworkPath(show)}
                      dateLabel={formatDate(episode.published_at)}
                      dateIso={episode.published_at}
                      secondaryLabel={duration}
                      appleUrl={null}
                      spotifyUrl={null}
                    />
                  ) : (
                    <>
                      <h2>{episode.title}</h2>
                      <p className="muted">{formatDate(episode.published_at)}</p>
                      <p className="muted">Audio is not available for this episode yet.</p>
                    </>
                  )}
                  {episode.show_notes ? (
                    <p className="muted" style={{ whiteSpace: "pre-wrap" }}>
                      {episode.show_notes}
                    </p>
                  ) : null}
                  {src ? (
                    <p>
                      <a href={withDownload(src)} download>
                        Download episode
                      </a>
                    </p>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
