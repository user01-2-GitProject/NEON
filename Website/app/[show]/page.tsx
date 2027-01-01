import type { Metadata } from "next";
import OfficialBadge from "@/components/OfficialBadge";
import Link from "next/link";
import { notFound } from "next/navigation";
import EpisodeAudio from "@/components/EpisodeAudio";
import EpisodeSquare from "@/components/EpisodeSquare";
import { publicAudioPath } from "@/lib/catalog";
import { artworkPath } from "@/lib/cover";
import { episodeArtwork } from "@/lib/episode-art";
import { sql } from "@/lib/db";
import { parseCorrections } from "@/lib/corrections";
import { CorrectionFlag } from "@/components/CorrectionFlag";
import { findGenre, genreIncludesShow } from "@/lib/genres";
import DeskPrompt from "@/components/DeskPrompt";
import "./genre.css";

const desks: Record<string, [string, string, string]> = {
  news: ["The City Desk", "Latest headlines", "One local headline, three perspectives and the story behind it"],
  sports: ["The Press Box", "Game day", "Relive the final drive of a classic Washington football game"],
  comedy: ["The Velvet Curtain", "On the bill", "A deadpan advice show for people with impossibly petty problems"],
  tech: ["The Observatory", "Field notes", "One science fiction invention that became real"],
  entertainment: ["The Picture Palace", "Now showing", "How a favorite book changed on its way to the big screen"],
  "true-crime": ["The Case Files", "Case notes", "How a landmark court decision changed everyday life"],
  global: ["World Service", "Dispatches", "The same day in three port cities around the world"],
  history: ["The Archives", "From the stacks", "The forgotten people behind a familiar street name"],
  parenting: ["The Playroom", "Family picks", "Weekend adventures for families on a rainy day in DC"],
};

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ show: string }> };
type Episode = {
  id: string;
  title: string;
  show_id: string;
  show_title: string;
  is_official: boolean;
  audio_url: string | null;
  image_url: string | null;
  show_image_url: string | null;
  default_episode_art_url: string | null;
  rss_token: string;
  genres: string[] | null;
  corrections: string | null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const genre = findGenre((await params).show);
  if (!genre) notFound();
  const name = genre.heading ?? genre.label;

  return {
    title: `${name} · NEON Podcasts`,
    description: genre.description,
    alternates: { canonical: `/${genre.slug}` },
  };
}

function EpisodeCard({ episode }: { episode: Episode }) {
  const audio = publicAudioPath(episode.audio_url, episode.rss_token);

  return (
    <>
      <p className="genre-show-name"><Link className="show-title-text" href={`/shows/${episode.show_id}`}>{episode.is_official ? <OfficialBadge size={22} /> : null}{episode.show_title}</Link></p>
      <h3><Link className="episode-title-text" href={`/episodes/${episode.id}`}>{episode.title}</Link></h3>
      <CorrectionFlag compact corrections={parseCorrections(episode.corrections)} href={`/episodes/${episode.id}`} />
      {audio && <EpisodeAudio track={{
        id: episode.id,
        src: audio,
        title: episode.title,
        showTitle: episode.show_title,
        art: episodeArtwork(episode) ?? episode.default_episode_art_url ?? artworkPath({ id: episode.show_id, title: episode.show_title, image_url: episode.show_image_url }),
      }} />}
    </>
  );
}

function episodeArt(episode: Episode): string {
  return episodeArtwork(episode)
    ?? (episode.image_url?.startsWith("http") ? episode.image_url : null)
    ?? episode.default_episode_art_url
    ?? artworkPath({ id: episode.show_id, title: episode.show_title, image_url: episode.show_image_url });
}

export default async function GenrePage({ params }: Props) {
  const genre = findGenre((await params).show);
  if (!genre) notFound();
  const [room, section, idea] = desks[genre.slug] ?? ["Broadcasting House", "Latest episodes", genre.label];
  const isNews = genre.slug === "news";
  const matchesGenre = (episode: Episode) => genreIncludesShow(genre, { id: episode.show_id, title: episode.show_title, genres: episode.genres });

  let episodes: Episode[] = [];
  let unavailable = false;
  try {
    const active = (await sql`select id, title, genres from shows where is_active`) as { id: string; title: string; genres: string[] | null }[];
    const ids = JSON.stringify(active.filter((show) => genreIncludesShow(genre, show)).map((show) => show.id));
    episodes = (await sql`
      select s.id as show_id, s.title as show_title, s.is_official, s.genres, s.rss_token,
             e.id, e.title, e.audio_url, e.corrections, e.image_url,
             s.image_url as show_image_url, s.default_episode_art_url
      from shows s
      join episodes e on e.show_id = s.id and e.status = 'published' and e.audio_url is not null
      where s.is_active and s.id in (select value from json_each(${ids}))
      order by e.published_at desc nulls last, e.created_at desc, e.id desc
      limit 60
    `) as Episode[];
  } catch {
    unavailable = true;
  }

  const lead = isNews
    ? episodes.find((episode) => episode.audio_url && matchesGenre(episode))
    : undefined;

  return (
    <main className="genre-page" data-desk={genre.slug}>
      <header className="genre-hero">
        <div className="genre-hero-copy">
          <p className="genre-kicker">NEON · {room}</p>
          <h1>{genre.heading ?? genre.label}</h1>
          <DeskPrompt key={genre.slug} idea={idea} />
        </div>
        {lead && (
          <section className="genre-card genre-lead-card">
            <p className="genre-card-kicker">Featured</p>
            <h2>Top story</h2>
            <EpisodeCard episode={lead} />
          </section>
        )}
      </header>
      <section className="genre-content">
        <h2>{section}</h2>
        {unavailable ? (
          <p>Episodes are temporarily unavailable. Please try again later.</p>
        ) : episodes.length ? (
          <ul className="genre-squares">
            {episodes.map((episode) => (
              <li key={episode.id}>
                <EpisodeSquare
                  showId={episode.show_id}
                  showTitle={episode.show_title}
                  isOfficial={episode.is_official}
                  corrections={parseCorrections(episode.corrections)}
                  track={{
                    id: episode.id,
                    src: publicAudioPath(episode.audio_url, episode.rss_token) ?? "",
                    title: episode.title,
                    showTitle: episode.show_title,
                    art: episodeArt(episode),
                  }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p>Be the first to publish a {genre.label} show.</p>
        )}
        <footer className="genre-footer">
          <Link href="/browse">Browse all shows</Link>
        </footer>
      </section>
    </main>
  );
}
