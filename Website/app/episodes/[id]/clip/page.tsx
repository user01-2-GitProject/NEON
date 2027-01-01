import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import ClipMaker from "@/components/ClipMakerLoader";
import { publicAudioPath } from "@/lib/catalog";
import { artworkPath } from "@/lib/cover";
import { sql } from "@/lib/db";
import { episodeArtwork } from "@/lib/episode-art";
import { offersClip } from "@/lib/clip-access";
import { pagePath, shareArtPath, SITE_ORIGIN } from "@/lib/share-links";
import { viewingAsOwner } from "@/lib/view-as-server";
import { embedsOff, episodeVersion, findEpisode } from "@/lib/sharing";
import "./clip.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Make a video clip | NEON", robots: { index: false } };

type Props = { params: Promise<{ id: string }> };

// Only published episodes: the clip is made from what the episode's own page
// already plays and prints. A maker who switched players off for other websites
// keeps this to themselves too.
export default async function ClipPage({ params }: Props) {
  const episode = await findEpisode(sql, (await params).id);
  const src = episode && publicAudioPath(episode.audio_url, episode.rss_token);
  if (!episode || !src) notFound();
  const session = await auth();
  const [[more], off, owner] = await Promise.all([
    sql`select e.script, s.user_id from episodes e join shows s on s.id = e.show_id where e.id = ${episode.id}` as unknown as Promise<{ script: string | null; user_id: string | null }[]>,
    embedsOff(sql, episode.show_id),
    viewingAsOwner(session),
  ]);
  if (off && !(await offersClip(session, more))) notFound();
  const showArt = artworkPath({ id: episode.show_id, title: episode.show_title, image_url: episode.show_image_url });
  return (
    <main className="container clip-page">
      <ClipMaker
        onNeon={owner}
        episode={{
          id: episode.id,
          title: episode.title,
          show: episode.show_title,
          script: more?.script ?? "",
          src,
          seconds: episode.duration_seconds,
          art: [episodeArtwork(episode) ?? episode.default_episode_art_url ?? showArt, shareArtPath("episode", episode.id, "square", episodeVersion(episode))],
          link: `${SITE_ORIGIN}${pagePath("episode", episode.id)}`,
          site: new URL(SITE_ORIGIN).hostname.replace(/^www\./, ""),
        }}
      />
    </main>
  );
}
