import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { cadenceLabel } from "@/lib/cadence";
import OfficialBadge from "@/components/OfficialBadge";
import MiniPlayer from "@/components/MiniPlayer";
import UsageMeter from "@/components/UsageMeter";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { getHomeRails } from "@/lib/home-rails";
import { activeViewers } from "@/lib/live-channel";
import { subscriberEmail } from "@/lib/subscriptions";

import "./neon-home.css";
import "./live/live.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "NEON Podcasts | Needlessly Engineered Online Network",
  description: "Listen to independent podcasts on news, Washington, DC sports, markets, history, and more from the Needlessly Engineered Online Network.",
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const session = await auth();
  const email = subscriberEmail(session);
  let rails = {
    your_shows: [],
    official: [],
    fresh_episodes: [],
    everything: [],
  } as Awaited<ReturnType<typeof getHomeRails>>;
  let dbError: string | null = null;
  try {
    rails = await getHomeRails(sql, email);
  } catch (err) {
    dbError = err instanceof Error ? err.message : String(err);
  }
  // NEON Live runs only while someone is listening; flag it when it is.
  let listening = 0;
  try {
    listening = await activeViewers(sql);
  } catch {
    listening = 0;
  }

  const featured = rails.everything[0] ?? rails.official[0] ?? null;
  const gridShows = rails.official.length >= 4
    ? rails.official.slice(0, 4)
    : rails.everything.slice(0, 4);
  const featureShow = rails.fresh_episodes[0] ?? null;
  const thumbEpisodes = rails.fresh_episodes.slice(1, 3);
  const wordShow = rails.your_shows[0] ?? rails.official[0] ?? null;

  return (
    <div className="app-shell">

      <main className="home-feed">
        <UsageMeter />

        {dbError ? (
          <div className="blend-cream" style={{ padding: 20 }}>
            <div className="panel">
              <h2>Database not reachable</h2>
              <p className="muted">Set <code>DATABASE_URL</code> and run <code>npm run db:migrate</code>.</p>
              <p className="error">{dbError}</p>
            </div>
          </div>
        ) : null}

        {/* Live lives on /live; the home page only flags it while people are listening. */}
        {listening > 0 ? (
          <Link href="/live" className="live-strip">
            <span className="live-strip-badge">● LIVE</span>
            <span className="live-strip-title">NEON Live · {listening} listening</span>
            <span className="live-strip-go" aria-hidden="true">Watch →</span>
          </Link>
        ) : null}

        {/* NEON Branding Bar */}
        <div className="blend-navy neon-branding">
          <span className="neon-branding-logo">NEON</span>
          <span className="neon-branding-dot" />
          <h1 className="neon-branding-name">Needlessly Engineered Online Network</h1>
        </div>

        {/* 2×2 Show Grid */}
        {gridShows.length > 0 ? (
          <section className="blend-cream show-grid-section">
            <div className="show-grid-2x2">
              {gridShows.map((show) => (
                <Link href={`/shows/${show.id}`} key={show.id} className="grid-card">
                  <Image
                    className="grid-card-art"
                    src={show.image_url}
                    alt={show.title}
                    width={320}
                    height={320}
                    unoptimized
                  />
                  <h3 className="grid-card-title show-title-text">
                    {show.is_official ? <OfficialBadge size={16} /> : null}
                    {show.title}
                  </h3>
                  <p className="muted grid-card-meta">
                    {show.episode_count} ep{show.episode_count === 1 ? "" : "s"}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* Feature Card */}
        {featureShow ? (
          <section className="blend-navy feature-section">
            <Link
              href={`/episodes/${featureShow.id}`}
              className="feature-card"
            >
              <Image
                className="feature-card-art"
                src={featureShow.image_url}
                alt={featureShow.title}
                width={800}
                height={450}
                unoptimized
              />
              <div className="feature-card-body">
                <h3 className="feature-card-title episode-title-text">{featureShow.title}</h3>
                <ul className="feature-card-list">
                  <li className="show-title-text">{featureShow.show_title}</li>
                  <li>New episode</li>
                  <li>Tap to listen →</li>
                </ul>
              </div>
            </Link>
          </section>
        ) : null}

        {/* Two-up Thumbnails */}
        {thumbEpisodes.length > 0 ? (
          <section className="blend-cream thumb-section">
            <div className="thumb-row">
              {thumbEpisodes.map((ep) => (
                <Link href={`/episodes/${ep.id}`} key={ep.id} className="thumb-card">
                  <Image
                    className="thumb-card-art"
                    src={ep.image_url}
                    alt={ep.title}
                    width={400}
                    height={300}
                    unoptimized
                  />
                  <h3 className="thumb-card-title episode-title-text">{ep.title}</h3>
                  <p className="muted show-title-text">{ep.show_title}</p>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* Word Card */}
        {wordShow ? (
          <section className="blend-slate word-section">
            <div className="word-card">
              <h3 className="word-card-title show-title-text">{wordShow.title}</h3>
              <p className="word-card-body description-text">
                {wordShow.description ??
                  `${cadenceLabel(wordShow.cadence, wordShow.air_days)} · ${wordShow.episode_count} episode${wordShow.episode_count === 1 ? "" : "s"}. Tap to explore the full catalog.`}
              </p>
            </div>
          </section>
        ) : null}

        {/* Fresh Episodes rail — keeps the existing horizontal scroll for overflow */}
        {rails.fresh_episodes.length > 3 ? (
          <section className="blend-navy" style={{ padding: "20px 16px" }}>
            <div className="rail-heading rail-heading-on-navy">
              <h2>New episodes</h2>
              <Link href="/browse" className="rail-more">See all →</Link>
            </div>
            <div className="rail-track">
              {rails.fresh_episodes.slice(3).map((ep) => (
                <Link href={`/episodes/${ep.id}`} className="rail-card" key={ep.id}>
                  <Image
                    className="rail-card-art"
                    src={ep.image_url}
                    alt=""
                    width={320}
                    height={320}
                    unoptimized
                  />
                  <h3 className="rail-card-title episode-title-text">
                    {ep.is_official ? <OfficialBadge size={16} /> : null}
                    <span>{ep.title}</span>
                  </h3>
                  <p className="muted rail-card-meta show-title-text">{ep.show_title}</p>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </main>

      <MiniPlayer
        title={featured?.title}
        subtitle={featured ? "NEON" : undefined}
        imageUrl={featured?.image_url}
      />
    </div>
  );
}
