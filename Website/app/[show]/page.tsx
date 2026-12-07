import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { publicAudioPath } from "@/lib/catalog";
import { artworkPath } from "@/lib/cover";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { getGenreEdition, type GenreEpisode } from "@/lib/genre-editions";
import { GENRE_EDITORIAL, type GenreSlug } from "@/lib/genre-editorial";
import { findGenre } from "@/lib/genres";
import "./genre.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ show: string }> };
const compactDesks: ReadonlySet<GenreSlug> = new Set(["tech", "money", "history", "true-crime"]);
const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York",
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const genre = findGenre((await params).show);
  if (!genre) notFound();

  return {
    title: `${genre.heading ?? genre.label} · NEON Podcasts`,
    description: GENRE_EDITORIAL[genre.slug].description,
    alternates: { canonical: `/${genre.slug}` },
  };
}

function EpisodeCard({ episode, featured = false, compact = false }: { episode: GenreEpisode; featured?: boolean; compact?: boolean }) {
  const audio = compact ? null : publicAudioPath(episode.audio_url, episode.rss_token);
  const cover = artworkPath({ id: episode.show_id, title: episode.show_title, image_url: episode.show_image_url });
  const date = episode.published_at ? new Date(episode.published_at) : null;
  return (
    <article className={`genre-card${featured ? " genre-card-featured" : ""}${compact ? " genre-card-compact" : ""}`}>
      <Image className="genre-artwork" src={cover} alt="" width={256} height={256} unoptimized />
      <div className="genre-card-copy">
        {featured && <p className="genre-card-kicker">Lead story</p>}
        <p className="genre-byline">
          <Link href={`/shows/${episode.show_id}`}>{episode.show_title}</Link>
          {date && Number.isFinite(date.getTime()) && <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>}
        </p>
        <h3><Link className="genre-episode-title" href={`/episodes/${episode.id}`}>{episode.title}</Link></h3>
        {audio && <audio controls preload="none" src={audio} aria-label={`Play ${episode.title}`} />}
      </div>
    </article>
  );
}

export default async function GenrePage({ params }: Props) {
  const genre = findGenre((await params).show);
  if (!genre) notFound();

  const name = genre.heading ?? genre.label;
  const editorial = GENRE_EDITORIAL[genre.slug];
  const edition = await getGenreEdition(sql, genre).catch((error: unknown) => {
    sanitizeError(error, `genre:${genre.slug}`);
    return null;
  });

  const compact = compactDesks.has(genre.slug);
  const lineup = edition?.lead ? [edition.lead, ...edition.episodes] : [];
  return (
    <main className="genre-page" data-desk={genre.slug}>
      <header className="genre-masthead neon-blue-print">
        <div className="genre-hero">
          <div className="genre-hero-copy">
            <p className="genre-kicker">NEON <span aria-hidden="true">/</span> {editorial.marker}</p>
            <h1>{name}</h1>
            <p className="genre-headline">{editorial.headline}</p>
            <p className="genre-description">{editorial.description}</p>
          </div>
          <div className="genre-edition">
            <p className="genre-edition-label">{editorial.edition}</p>
            <ul aria-label="Topics covered">
              {editorial.beats.map((beat) => <li key={beat}>{beat}</li>)}
            </ul>
          </div>
        </div>
      </header>

      <div className="blend-cream genre-paper">
        <section className="genre-content" aria-labelledby="genre-latest">
          <h2 id="genre-latest">{editorial.section}</h2>
          {!edition ? (
            <div className="genre-empty">
              <p>Episodes are temporarily unavailable. Please try again later.</p>
              <Link href="/browse">Browse all shows <span aria-hidden="true">→</span></Link>
            </div>
          ) : compact && lineup.length > 0 ? (
            <ol className="genre-lineup">
              {lineup.map((episode) => <li key={episode.id}><EpisodeCard episode={episode} compact /></li>)}
            </ol>
          ) : edition.lead ? (
            <>
              <EpisodeCard episode={edition.lead} featured />
              {edition.episodes.length > 0 && (
                <ul className="genre-episodes">
                  {edition.episodes.map((episode) => <li key={episode.id}><EpisodeCard episode={episode} /></li>)}
                </ul>
              )}
            </>
          ) : (
            <div className="genre-empty">
              <p>No episodes have been published to this desk yet.</p>
              <Link href="/browse">Browse all shows <span aria-hidden="true">→</span></Link>
            </div>
          )}
        </section>

        {edition && edition.network.length > 0 && (
          <section className="genre-content" aria-labelledby="genre-network">
            <h2 id="genre-network">Around the network</h2>
            <ul className="genre-episodes">
              {edition.network.map((episode) => <li key={episode.id}><EpisodeCard episode={episode} /></li>)}
            </ul>
          </section>
        )}
        <footer className="genre-footer">
          <Link href="/">Back to the front page <span aria-hidden="true">→</span></Link>
          {genre.slug === "news" && <Link href="/sports">Visit the sports desk <span aria-hidden="true">→</span></Link>}
        </footer>
      </div>
    </main>
  );
}
