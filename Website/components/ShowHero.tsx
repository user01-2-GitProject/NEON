import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { cadenceLabel } from "@/lib/cadence";
import { artworkPath } from "@/lib/cover";
import { genresForShow } from "@/lib/genres";
import { playsLabel, type PlayStats } from "@/lib/plays";
import type { Show } from "@/lib/types";
import DeleteShowButton from "@/components/DeleteShowButton";
import OfficialBadge from "@/components/OfficialBadge";
import OfficialToggle from "@/components/OfficialToggle";
import ShowArtworkForm from "@/components/ShowArtworkForm";
import ListenLinksForm from "@/components/ListenLinksForm";
import ShowPlatformLinks from "@/components/ShowPlatformLinks";

// "18:00" → "6:00 PM"
export function friendlyTime(hhmm: string): string {
  const [h, m = "00"] = hhmm.split(":");
  const hour = Number(h);
  if (!Number.isFinite(hour)) return hhmm;
  return `${hour % 12 || 12}:${m.slice(0, 2)} ${hour < 12 ? "AM" : "PM"}`;
}

// Product-page header for a show: large display title, gold hairline, and an
// art + actions column that stays reachable while the episode list scrolls.
export default function ShowHero({
  show,
  owner,
  manager = owner,
  justSaved,
  plays,
  children,
}: {
  show: Show;
  owner: boolean;
  /** Owners and the person who made the show. */
  manager?: boolean;
  justSaved: boolean;
  /** Plays counted by NEON across every app (lib/plays.ts). */
  plays?: PlayStats;
  children?: ReactNode;
}) {
  const meta = [
    cadenceLabel(show.cadence, show.air_days),
    show.cadence !== "manual" && show.schedule_time ? `at ${friendlyTime(show.schedule_time)}` : null,
    `~${show.target_minutes} min`,
    `timezone ${show.timezone}`,
  ].filter(Boolean);

  const genres = genresForShow(show);

  return (
    <section className="show-detail" aria-labelledby="show-detail-title">
      <div className="show-detail-aside">
        <Image
          className="show-detail-art"
          src={artworkPath(show)}
          alt={`${show.title} artwork`}
          width={640}
          height={640}
          unoptimized
          priority
        />
        {manager ? (
          <div className="show-detail-actions">
            <Link href={`/shows/${show.id}/lines`} className="btn primary">Change anything</Link>
            <Link href={`/shows/${show.id}/edit`} className="btn secondary">✏️ Edit show</Link>
            <Link href={`/shows/${show.id}/edit#schedule`} className="btn secondary">🗓️ Edit schedule</Link>
            <Link href={`/shows/${show.id}/edit#genres`} className="btn secondary">🏷️ Edit genres</Link>
            {owner ? <OfficialToggle showId={show.id} initialOfficial={!!show.is_official} /> : null}
            <ShowArtworkForm showId={show.id} initialImageUrl={show.image_url ?? null} />
            <ShowArtworkForm episode showId={show.id} initialImageUrl={show.default_episode_art_url ?? null} />
            {owner ? <ListenLinksForm showId={show.id} initialApple={show.apple_podcasts_url ?? null} initialSpotify={show.spotify_url ?? null} /> : null}
            {owner ? <DeleteShowButton showId={show.id} showTitle={show.title} /> : null}
          </div>
        ) : null}
      </div>

      <div className="show-detail-main">
        <p className="eyebrow">NEON Podcast</p>
        <h1 id="show-detail-title" className="show-detail-title">
          {show.is_official ? <OfficialBadge size={40} /> : null}
          {show.title}
        </h1>
        {genres.length > 0 ? (
          <ul className="genre-tags" aria-label="Genres">
            {genres.map((genre) => (
              <li key={genre.slug}><Link className="genre-tag" href={`/${genre.slug}`}>{genre.heading ?? genre.label}</Link></li>
            ))}
          </ul>
        ) : manager ? (
          <p className="muted"><Link href={`/shows/${show.id}/edit#genres`}>Add genres</Link> so listeners find this show on the genre pages.</p>
        ) : null}
        <p className="show-detail-description">{show.description || "No description."}</p>
        <p className="muted show-detail-meta">{[...meta, plays && plays.total > 0 ? playsLabel(plays.total) : null].filter(Boolean).join(" · ")}</p>
        {manager && plays && plays.total > 0 ? (
          <p className="muted play-sources">Where people listen: {plays.bySource.map((row) => `${row.label} ${row.plays.toLocaleString("en-US")}`).join(" · ")}</p>
        ) : null}
        {manager && justSaved ? (
          <div className="notice-safe" role="status">
            <strong>Saved.</strong> Your episodes are all still here. New episodes will use your changes.
          </div>
        ) : null}
        {manager ? (
          <p className="muted">Editing is safe. You won&apos;t start over, and your episodes stay put.</p>
        ) : null}
        <Link className="btn secondary show-detail-listen" href={`/listen/${show.rss_token}`}>Listen to this show →</Link>
        <ShowPlatformLinks apple={show.apple_podcasts_url} spotify={show.spotify_url} />
        {show.video_url ? (
          <p style={{ marginTop: 12 }}>
            <a className="btn secondary" href={show.video_url} target="_blank" rel="noreferrer">
              Watch the video podcast ↗
            </a>
          </p>
        ) : null}
        {children}
      </div>
    </section>
  );
}
