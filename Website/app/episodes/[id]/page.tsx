import type { Metadata } from "next";
import OfficialBadge from "@/components/OfficialBadge";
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
import EpisodePlayer from "@/components/EpisodePlayer";
import ShareButton from "@/components/ShareButton";
import { auth } from "@/auth";
import { offersClip } from "@/lib/clip-access";
import { episodePlayStats, playsLabel } from "@/lib/plays";
import { parseMoment, playerLink, shareArtPath } from "@/lib/share-links";
import { downloadPath, episodeVersion } from "@/lib/sharing";
import DonatedCredit from "@/components/donate/DonatedCredit";
import { creditsFor } from "@/lib/voice-donation";
import { donationsAre } from "@/lib/voice-donation-door";
import { parseVoicesUsed, voicesCredit } from "@/lib/voices";
import "../../voices/voice-donation.css";
import "./episode-player.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string | string[] }> };
type PublicEpisode = {
  title: string;
  show_id: string;
  user_id: string | null;
  show_title: string;
  show_is_official: boolean;
  show_notes: string | null;
  script: string | null;
  audio_url: string | null;
  rss_token: string;
  published_at: string | null;
  image_url: string | null;
  default_episode_art_url: string | null;
  show_image_url: string | null;
  corrections: string | null;
  voices: string | null;
  read_by: string | null;
};

/** Seconds in, for a link shared at a moment (?t=83). */
const startOf = (t: string | string[] | undefined) => parseMoment(typeof t === "string" ? t : null);

const getEpisode = cache(async (id: string) => {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [episode] = (await sql`
    select e.title, e.show_id, s.user_id, e.show_notes, e.script, e.audio_url, e.published_at, e.image_url, e.corrections, e.voices,
           (select r.tts_provider from runs r where r.episode_id = e.id and r.status = 'done' order by r.started_at desc limit 1) as read_by,
           s.title as show_title, s.is_official as show_is_official, s.rss_token, s.image_url as show_image_url, s.default_episode_art_url
    from episodes e join shows s on s.id = e.show_id
    where e.id = ${id} and e.status = 'published' and s.is_active
  `) as PublicEpisode[];
  if (!episode) notFound();
  return { ...episode, id: id.toLowerCase() };
});

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const { t } = await searchParams;
  const episode = await getEpisode(id);
  const card = { url: shareArtPath("episode", episode.id, "card", episodeVersion(episode)), width: 1200, height: 630, alt: `${episode.title} artwork` };
  const title = `${episode.title} | ${episode.show_title}`;
  const description = episode.show_notes?.replace(/\s+/g, " ").trim().slice(0, 155) || `Listen to ${episode.title} from ${episode.show_title} on NEON.`;
  return {
    title,
    description,
    alternates: { canonical: `/episodes/${episode.id}`, types: playerLink("episode", episode.id, startOf(t)) },
    robots: { index: Boolean(episode.show_notes?.trim() && episode.audio_url), follow: true },
    openGraph: {
      type: "article",
      siteName: "NEON",
      title,
      description,
      url: `/episodes/${id.toLowerCase()}`,
      images: [card],
      publishedTime: episode.published_at ?? undefined,
      authors: [episode.show_title],
    },
    twitter: { card: "summary_large_image", title, description, images: [card] },
  };
}

// The show's "Listen on" links arrive with migration 0012; until then (or if
// the read fails) the player simply shows no buttons.
async function listenLinks(showId: string): Promise<{ apple: string | null; spotify: string | null }> {
  try {
    const [row] = (await sql`
      select apple_podcasts_url, spotify_url from shows where id = ${showId}
    `) as { apple_podcasts_url: string | null; spotify_url: string | null }[];
    return { apple: row?.apple_podcasts_url ?? null, spotify: row?.spotify_url ?? null };
  } catch {
    return { apple: null, spotify: null };
  }
}

export default async function EpisodePage({ params, searchParams }: Props) {
  const { t } = await searchParams;
  const episode = await getEpisode((await params).id);
  const audio = publicAudioPath(episode.audio_url, episode.rss_token);
  const file = downloadPath(episode.audio_url, episode.rss_token);
  const date = episode.published_at ? new Date(episode.published_at) : null;
  const art = episodeArtwork(episode) ?? episode.default_episode_art_url;
  const showArt = artworkPath({ id: episode.show_id, title: episode.show_title, image_url: episode.show_image_url });
  const [links, plays, clip] = await Promise.all([listenLinks(episode.show_id), episodePlayStats(sql, episode.id), auth().then((session) => offersClip(session, episode))]);
  // Older episodes only know which service their last run used.
  const credit = audio ? voicesCredit(parseVoicesUsed(episode.voices) ?? { by: episode.read_by ? [episode.read_by] : [] }) : null;
  const donors = parseVoicesUsed(episode.voices)?.donated?.length && (await donationsAre()) ? await creditsFor(sql, episode.voices) : [];
  const dateLabel = date ? date.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "America/Detroit" }) : null;
  return (
    <main className="container episode-page">
      {audio ? (
        <EpisodePlayer
          id={episode.id}
          src={audio}
          title={episode.title}
          showTitle={episode.show_title}
          official={episode.show_is_official}
          showHref={`/shows/${episode.show_id}`}
          artUrl={art}
          showArt={showArt}
          dateLabel={dateLabel}
          dateIso={date ? date.toISOString() : null}
          secondaryLabel={plays.total > 0 ? playsLabel(plays.total) : null}
          appleUrl={links.apple}
          spotifyUrl={links.spotify}
          startAt={startOf(t)}
        />
      ) : (
        <section className="episode-player episode-player-silent">
          <Image className="episode-player-art" src={art ?? showArt} alt="" width={480} height={480} unoptimized priority />
          <div className="episode-player-main">
            <Link href={`/shows/${episode.show_id}`} className="episode-player-show show-title-text">
              {art && <Image className="episode-player-show-art" src={showArt} width={56} height={56} alt="" unoptimized />}
              {episode.show_is_official ? <OfficialBadge size={22} /> : null}
              {episode.show_title}
            </Link>
            <h1 className="episode-player-title episode-title-text">{episode.title}</h1>
            {date && dateLabel ? <p className="episode-player-meta"><time dateTime={date.toISOString()}>{dateLabel}</time></p> : null}
          </div>
        </section>
      )}
      <div className="episode-actions">
        <ShareButton kind="episode" id={episode.id} title={episode.title} clip={clip && audio ? `/episodes/${episode.id}/clip` : null} />
        {file ? <a href={file} download className="share-button">Download episode</a> : null}
      </div>
      {parseCorrections(episode.corrections)?.length || episode.show_notes?.trim() || episode.script?.trim() ? (
      <article className="panel">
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
      ) : null}
      <DonatedCredit voices={donors} episode={episode.id} />
      {credit ? <p className="muted" style={{ fontSize: 13 }}>{credit}</p> : null}
    </main>
  );
}
