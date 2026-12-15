import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import Image from "next/image";
import { publicAudioPath } from "@/lib/catalog";
import { artworkPath } from "@/lib/cover";
import { episodeArtwork } from "@/lib/episode-art";
import { sql } from "@/lib/db";
import { parseCorrections } from "@/lib/corrections";
import { CorrectionFlag } from "@/components/CorrectionFlag";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };
type PublicEpisode = {
  title: string;
  show_id: string;
  show_title: string;
  show_notes: string | null;
  script: string | null;
  audio_url: string | null;
  rss_token: string;
  published_at: string | null;
  image_url: string | null;
  show_image_url: string | null;
  corrections: string | null;
};

const getEpisode = cache(async (id: string) => {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [episode] = (await sql`
    select e.title, e.show_id, e.show_notes, e.script, e.audio_url, e.published_at, e.image_url, e.corrections,
           s.title as show_title, s.rss_token, s.image_url as show_image_url
    from episodes e join shows s on s.id = e.show_id
    where e.id = ${id} and e.status = 'published' and s.is_active
  `) as PublicEpisode[];
  if (!episode) notFound();
  return { ...episode, id: id.toLowerCase() };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const episode = await getEpisode(id);
  const episodeArt = episodeArtwork(episode) ?? artworkPath({ id: episode.show_id, title: episode.show_title, image_url: episode.show_image_url });
  const title = `${episode.title} | ${episode.show_title}`;
  const description = episode.show_notes?.replace(/\s+/g, " ").trim().slice(0, 155) || `Listen to ${episode.title} from ${episode.show_title} on NEON.`;
  return {
    title,
    description,
    alternates: { canonical: `/episodes/${id.toLowerCase()}` },
    robots: { index: Boolean(episode.show_notes?.trim() && episode.audio_url), follow: true },
    openGraph: {
      type: "article",
      title,
      description,
      url: `/episodes/${id.toLowerCase()}`,
      images: [{ url: episodeArt, alt: `${episode.title} artwork` }],
      publishedTime: episode.published_at ?? undefined,
      authors: [episode.show_title],
    },
    twitter: { card: "summary_large_image", title, description, images: [episodeArt] },
  };
}

export default async function EpisodePage({ params }: Props) {
  const episode = await getEpisode((await params).id);
  const audio = publicAudioPath(episode.audio_url, episode.rss_token);
  const date = episode.published_at && new Date(episode.published_at);
  return (
    <main className="container">
      <article className="panel">
        <Image
          src={episodeArtwork(episode) ?? artworkPath({ id: episode.show_id, title: episode.show_title, image_url: episode.show_image_url })}
          alt=""
          width={240}
          height={240}
          unoptimized
          style={{ borderRadius: 12, display: "block", marginBottom: 12 }}
        />
        <Link href={`/shows/${episode.show_id}`} className="show-title-text">{episode.show_title}</Link>
        <h1 className="episode-title-text">{episode.title}</h1>
        {date && <p><time dateTime={date.toISOString()}>{date.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "America/Detroit" })}</time></p>}
        {audio && <audio controls preload="none" src={audio} aria-label={`Play ${episode.title}`} style={{ maxWidth: "100%" }} />}
        <CorrectionFlag corrections={parseCorrections(episode.corrections)} />
        {episode.show_notes?.trim() && (
          <section>
            <h2>Show notes</h2>
            <p className="description-text" style={{ whiteSpace: "pre-wrap" }}>{episode.show_notes}</p>
          </section>
        )}
        {episode.script?.trim() && (
          <details>
            <summary>Transcript / script</summary>
            <p style={{ whiteSpace: "pre-wrap" }}>{episode.script}</p>
          </details>
        )}
      </article>
    </main>
  );
}
