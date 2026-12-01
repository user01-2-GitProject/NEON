import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import type { Show, Episode } from "@/lib/types";
import { Metadata } from "next";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

function xmlEscape(value: string): string {
  return value
    .replace(/[&\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "\u0026")
    .replace(/</g, "\u003C")
    .replace(/>/g, "\u003E")
    .replace(/"/g, "\u0022")
    .replace(/'/g, "\u0027");
}

function generateJsonLd(show: Show, episodes: Episode[], origin: string): object {
  const podcastUrl = `${origin}/p/${show.id}`;
  const feedUrl = `${origin}/feed/${show.rss_token}`;

  const episodeItems = episodes
    .filter((e) => e.status === "published" && e.audio_url && e.published_at)
    .slice(0, 50)
    .map((episode) => ({
      "@type": "PodcastEpisode",
      name: episode.title,
      description: episode.show_notes,
      datePublished: episode.published_at,
      associatedMedia: {
        "@type": "MediaObject",
        contentUrl: new URL(episode.audio_url!, origin).href,
        encodingFormat: "audio/mpeg",
        duration: episode.duration_seconds
          ? `PT${Math.floor(episode.duration_seconds / 60)}M${episode.duration_seconds % 60}S`
          : undefined,
      },
      partOfSeries: {
        "@type": "PodcastSeries",
        name: show.title,
        url: podcastUrl,
      },
    }));

  return {
    "@context": "https://schema.org",
    "@type": "PodcastSeries",
    name: show.title,
    description: show.description || show.title,
    url: podcastUrl,
    image: new URL("/podcast-cover.png", origin).href,
    author: {
      "@type": "Organization",
      name: "NEON",
      url: origin,
    },
    publisher: {
      "@type": "Organization",
      name: "NEON",
      url: origin,
    },
    associatedMedia: {
      "@type": "MediaObject",
      contentUrl: feedUrl,
      encodingFormat: "application/rss+xml",
    },
    hasPart: episodeItems,
  };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const shows = (await sql`select * from shows where id = ${id} and is_public = true limit 1`) as Show[];
  const show = shows[0];
  if (!show) return { title: "Not Found" };

  const origin = process.env.NEXT_PUBLIC_APP_URL || "https://neon-podcasts.vercel.app";
  const podcastUrl = `${origin}/p/${show.id}`;
  const feedUrl = `${origin}/feed/${show.rss_token}`;
  const coverUrl = new URL("/podcast-cover.png", origin).href;

  return {
    title: show.title,
    description: show.description || `Listen to ${show.title} on NEON`,
    openGraph: {
      type: "website",
      title: show.title,
      description: show.description || `Listen to ${show.title} on NEON`,
      url: podcastUrl,
      siteName: "NEON",
      images: [
        {
          url: coverUrl,
          width: 1200,
          height: 1200,
          alt: show.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: show.title,
      description: show.description || `Listen to ${show.title} on NEON`,
      images: [coverUrl],
    },
    alternates: {
      types: {
        "application/rss+xml": feedUrl,
      },
    },
    other: {
      "rss-feed": feedUrl,
    },
  };
}

export default async function PublicShowPage({ params }: PageProps) {
  const { id } = await params;

  const shows = (await sql`select * from shows where id = ${id} and is_public = true limit 1`) as Show[];
  const show = shows[0];
  if (!show) notFound();

  const episodes = (await sql`
    select e.*, ea.content_type
    from episodes e
    join episode_audio ea on ea.episode_id = e.id
    where e.show_id = ${id}
      and e.status = 'published'
      and e.audio_url is not null
      and e.byte_size > 0
      and e.published_at is not null
    order by e.published_at desc, e.created_at desc
  `) as (Episode & { content_type: string })[];

  const origin = process.env.NEXT_PUBLIC_APP_URL || "https://neon-podcasts.vercel.app";
  const podcastUrl = `${origin}/p/${show.id}`;
  const feedUrl = `${origin}/feed/${show.rss_token}`;
  const coverUrl = new URL("/podcast-cover.png", origin).href;

  const jsonLd = generateJsonLd(show, episodes, origin);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <link rel="alternate" type="application/rss+xml" title={`${show.title} RSS Feed`} href={feedUrl} />
      <link rel="canonical" href={podcastUrl} />

      <main className="public-paper">
        <nav className="public-genres" aria-label="Podcast navigation">
          <a href="#top" className="selected">FRONT PAGE</a>
          <a href="#episodes">EPISODES</a>
          <a href="#subscribe" className="public-live">SUBSCRIBE</a>
        </nav>
        <section className="public-cream" id="top">
          <div className="public-dateline"><span>NEON PODCASTS</span><span>{show.cadence} edition</span><span>Free to listen</span></div>
          <header className="public-masthead">
            <span className="public-wordmark">NEON</span>
            <p>“All the shows that are fit to hear.”</p>
            <div />
          </header>
          <article className="public-lead">
            <img src={coverUrl} alt={`${show.title} cover`} />
            <div>
              <p className="public-kicker">THE LATEST FROM NEON</p>
              <h1>{show.title}</h1>
              <p className="public-description">{show.description || "No description."}</p>
              <span className="public-byline">{show.cadence} · about {show.target_minutes} minutes</span>
            </div>
          </article>
        </section>

        <section className="public-blue" id="episodes">
          <div className="public-break">THE BLUE PAGES</div>
          <div className="public-index-head"><h2>Latest episodes</h2><span>{episodes.length} published</span></div>
          {episodes.length === 0 ? <p className="public-empty">No episodes published yet.</p> : (
            <div className="public-episodes">
              {episodes.map((episode, index) => (
                <article key={episode.id} className={`public-episode${index === 0 ? " public-featured" : ""}`}>
                  <span className="public-episode-no">{String(index + 1).padStart(2, "0")}</span>
                  <div className="public-episode-copy">
                    {index === 0 && <p className="public-kicker">NEW EPISODE</p>}
                    <h3>{episode.title}</h3>
                    <p className="public-byline">
                      {new Date(episode.published_at!).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                      {episode.duration_seconds ? <> · {Math.floor(episode.duration_seconds / 60)}:{String(episode.duration_seconds % 60).padStart(2, "0")}</> : null}
                    </p>
                    {episode.show_notes && <div className="public-notes" dangerouslySetInnerHTML={{ __html: episode.show_notes }} />}
                    <audio controls preload="none" src={episode.audio_url!} aria-label={`Play ${episode.title}`} />
                  </div>
                </article>
              ))}
            </div>
          )}
          <nav className="public-subscribe" id="subscribe" aria-label="Subscribe to this podcast">
            <a href={feedUrl} className="public-subscribe-main">Subscribe via RSS</a>
            <a href={`https://podcasts.apple.com/podcast/id${show.rss_token}`} target="_blank" rel="noopener noreferrer">Apple Podcasts</a>
            <a href={`https://open.spotify.com/show/${show.rss_token}`} target="_blank" rel="noopener noreferrer">Spotify</a>
            <a href={`https://podcastindex.org/podcast/${show.rss_token}`} target="_blank" rel="noopener noreferrer">Podcast Index</a>
          </nav>
          <footer className="public-colophon">Needlessly Engineered Online Network<br />Robot-made, openly · Heard everywhere</footer>
        </section>
      </main>
    </>
  );
}
