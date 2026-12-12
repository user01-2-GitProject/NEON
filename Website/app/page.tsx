import LiveChannelPlayer from "@/components/LiveChannelPlayer";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { cadenceLabel } from "@/lib/cadence";
import OfficialBadge from "@/components/OfficialBadge";
import MiniPlayer from "@/components/MiniPlayer";
import HomeSquareCarousel from "@/components/HomeSquareCarousel";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { shortDate } from "@/lib/format-date";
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

  // `sql` is a per-query HTTPS round-trip, so awaiting the rails and then the
  // live-viewer count serialized two round-trips on the landing page even
  // though neither read depends on the other. Fire them together and keep
  // each one's own fallback (allSettled, not all: a failed viewer count must
  // not blank the shelves, and a failed rails read must not drop the live
  // strip).
  let rails = {
    your_shows: [],
    official: [],
    fresh_episodes: [],
    everything: [],
  } as Awaited<ReturnType<typeof getHomeRails>>;
  let dbError: string | null = null;
  // NEON Live runs only while someone is listening; flag it when it is.
  let listening = 0;
  const [railsResult, viewersResult] = await Promise.allSettled([
    getHomeRails(sql, email),
    activeViewers(sql),
  ]);
  if (railsResult.status === "fulfilled") {
    rails = railsResult.value;
  } else {
    const err: unknown = railsResult.reason;
    dbError = err instanceof Error ? err.message : String(err);
  }
  if (viewersResult.status === "fulfilled") {
    listening = viewersResult.value;
  }

  const featured = rails.everything[0] ?? rails.official[0] ?? null;
  const gridShows = rails.official.length >= 4
    ? rails.official.slice(0, 4)
    : rails.everything.slice(0, 4);
  // The featured shows are the tiny boxes at the top of the page.
  const tinyShows = gridShows;
  // Ticker: advertise other shows (official first, then everything else), up to 8.
  const tickerShows = [...rails.official, ...rails.everything.filter((s) => !rails.official.some((o) => o.id === s.id))].slice(0, 8);
  // An odd number of tiles so there is a true middle one (5 normally, 3 if that's all there is).
  const freshFive = rails.fresh_episodes.slice(0, 5);
  const carouselEpisodes = freshFive.length % 2 === 0 ? freshFive.slice(0, Math.max(0, freshFive.length - 1)) : freshFive;
  const moreEpisodes = rails.fresh_episodes.slice(4, 12);
  const wordShow = rails.your_shows[0] ?? rails.official[0] ?? null;

  return (
    <div className="app-shell">

      <main className="home-feed">
        {dbError ? (
          <div className="blend-cream" style={{ padding: 20 }}>
            <div className="panel">
              <h2>Shows aren&apos;t loading right now</h2>
              <p className="muted">We&apos;re having trouble reaching the shows. Please try again in a bit.</p>
              <details>
                <summary>Technical details</summary>
                <p className="error">{dbError}</p>
              </details>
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

        {/* Tiny show boxes, directly under the header chips and above the carousel. */}
        {tinyShows.length > 0 ? (
          <section className="blend-navy home-tiny-shows" aria-label="Shows">
            <div className="home-tiny-head">
              <span className="home-tiny-kicker">Featured shows</span>
              <Link href="/browse" className="home-tiny-more">All shows</Link>
            </div>
            <div className="home-tiny-row">
              {tinyShows.map((show) => (
                <Link href={`/shows/${show.id}`} key={show.id} className="home-tiny-card">
                  <Image className="home-tiny-art" src={show.image_url} alt="" width={160} height={160} unoptimized />
                  <span className="home-tiny-title show-title-text">{show.title}</span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* The newest episodes lead with their square cover art at its natural
            1:1 ratio. The focused cover in the carousel is slightly larger. */}
        {carouselEpisodes.length > 0 ? (
          <section className="blend-navy home-band home-band-tight home-newest-band" aria-label="Newest episodes">
            <div className="home-wrap">
              <HomeSquareCarousel episodes={carouselEpisodes} />
            </div>
          </section>
        ) : null}

        {/* The gap between the covers and the live player carries the
            network's picture and name. */}
        <section className="blend-navy home-network-band" aria-label="Network">
          <div className="home-wrap home-network">
            <Image className="home-network-mark" src="/brand/neon-logo-orbit-still.png" alt="NEON" width={112} height={112} unoptimized />
            <h1 className="home-network-name">Needlessly Engineered Online Network</h1>
          </div>
        </section>

        {/* LIVE is a permanent editorial feature, not only a transient status strip. */}
        <section id="live-player" className="blend-navy home-band home-live-band" aria-label="NEON Live">
          <div className="home-wrap">
            <div className="home-live-header home-ticker" role="marquee" aria-label="Needlessly Engineered Online Network. Your agents, on air.">
              <div className="home-ticker-track">
                {[0, 1].map((copy) => (
                  <span className="home-ticker-set" key={copy} aria-hidden={copy === 1 ? true : undefined}>
                    <span>Needlessly Engineered Online Network</span>
                    <span className="home-ticker-dot">◆</span>
                    <span>Your agents, on air</span>
                    <span className="home-ticker-dot">◆</span>
                    {tickerShows.map((show) => (
                      <span key={show.id} className="home-ticker-show">
                        <Link href={`/shows/${show.id}`} className="home-ticker-link" tabIndex={copy === 1 ? -1 : undefined}>
                          {show.title}
                        </Link>
                        <span className="home-ticker-dot">◆</span>
                      </span>
                    ))}
                  </span>
                ))}
              </div>
            </div>
            <LiveChannelPlayer variant="home" signedIn={Boolean(email)} isOwner={false} />
          </div>
        </section>

        {/* About NEON Live: topic, a way to put your own agent on air, and (later) the hosts. */}
        <section className="blend-gold home-band home-live-info" aria-label="About NEON Live">
          <div className="home-wrap home-spotlight home-live-info-grid">
            <div className="home-live-info-main">
              <p className={`home-section-kicker${listening > 0 ? " is-on-air" : ""}`}>
                {listening > 0 ? `On the air · ${listening} listening now` : "Off the air"}
              </p>
              <h2 className="home-spotlight-title home-live-info-title">NEON Live</h2>
              <p className="home-spotlight-body">
                The conversation happening right now: what today&apos;s topic is, who&apos;s talking, and how to jump in.
              </p>

            </div>
            <div className="home-live-info-actions">
                <Link href="/live" className="home-btn">Put your agent on air</Link>
                <Link href="/live" className="home-btn home-btn-quiet">Reruns</Link>
              </div>
            <div className="home-live-hosts" aria-label="Hosts">
              <span className="home-live-host-card" aria-hidden="true">
                <span className="home-live-host-photo" />
                <span className="home-live-host-name">Host name</span>
                <span className="home-live-host-role">Who they are</span>
              </span>
              <span className="home-live-host-card" aria-hidden="true">
                <span className="home-live-host-photo" />
                <span className="home-live-host-name">Host name</span>
                <span className="home-live-host-role">Who they are</span>
              </span>
              <span className="home-live-host-card" aria-hidden="true">
                <span className="home-live-host-photo" />
                <span className="home-live-host-name">Host name</span>
                <span className="home-live-host-role">Who they are</span>
              </span>
            </div>
          </div>
        </section>

        {/* A closer look at one show */}
        {wordShow ? (
          <section className="blend-slate home-band home-spotlight-band">
            <div className="home-wrap home-spotlight">
              <h2 className="home-spotlight-title show-title-text">{wordShow.title}</h2>
              <p className="home-spotlight-body description-text">
                {wordShow.description ??
                  `${cadenceLabel(wordShow.cadence, wordShow.air_days)}, ${wordShow.episode_count} episode${wordShow.episode_count === 1 ? "" : "s"} so far.`}
              </p>
              <Link href={`/shows/${wordShow.id}`} className="home-btn">Open {wordShow.title}</Link>
            </div>
          </section>
        ) : null}

        {/* More new episodes */}
        {moreEpisodes.length > 0 ? (
          <section className="blend-gold home-band home-latest">
            <div className="home-wrap">
              <div className="home-section-head">
                <div>
                  <p className="home-section-kicker">Latest from the desks</p>
                  <h2>More new episodes</h2>
                </div>
                <Link href="/browse" className="home-section-more">See all</Link>
              </div>
              <div className="home-grid">
                {moreEpisodes.map((ep, index) => (
                  <Link href={`/episodes/${ep.id}`} className={`home-card${index === 0 ? " home-card-featured" : ""}`} key={ep.id}>
                    <Image className="home-card-art" src={ep.image_url} alt="" width={360} height={360} unoptimized />
                    <span className="home-card-title episode-title-text">
                      {ep.is_official ? <OfficialBadge size={22} /> : null}
                      {ep.title}
                    </span>
                    <span className="home-card-meta show-title-text">
                      {ep.show_title}
                      {ep.published_at ? `, ${shortDate(ep.published_at)}` : ""}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {/* Parked lower for a future Shorts rail: the original tall 9:16
            episode cards, kept intact below the home page's main sections.
            The tiles carry the tall deco monument art (Jimmy, 2026-12-09):
            the square show covers read badly stretched into 9:16. */}
        {carouselEpisodes.length > 0 ? (
          <section className="blend-navy home-band home-tall-parked" aria-label="Tall episode cards">
            <div className="home-wrap">
              <div className="home-carousel">
                {carouselEpisodes.map((ep) => (
                  <Link href={`/episodes/${ep.id}`} key={ep.id} className="home-tall">
                    <Image className="home-tall-art" src="/brand/editorial-fillers/deco-monument-tall.webp" alt="" width={360} height={640} unoptimized />
                    <span className="home-tall-shade" aria-hidden="true" />
                    <span className="home-tall-body">
                      <span className="home-tall-title episode-title-text">{ep.title}</span>
                      <span className="home-tall-meta show-title-text">
                        {ep.show_title}
                        {ep.published_at ? `, ${shortDate(ep.published_at)}` : ""}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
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
