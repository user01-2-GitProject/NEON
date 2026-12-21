import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { cadenceLabel } from "@/lib/cadence";
import OfficialBadge from "@/components/OfficialBadge";
import HomeSquareCarousel, { type HomeSquareTile } from "@/components/HomeSquareCarousel";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { shortDate } from "@/lib/format-date";
import { getHomeRails } from "@/lib/home-rails";
import { showHref } from "@/lib/genres";
import { activeViewers } from "@/lib/live-channel";
import { subscriberEmail } from "@/lib/subscriptions";
import { BLOG_POSTS, GALLERY, YOUTUBE_CHANNEL_URL, homeVideoSrc } from "@/lib/home-media";

import "./neon-home.css";
import "./live/live.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "NEON Podcasts | Needlessly Engineered Online Network",
  description: "Listen to independent podcasts on news, Washington, DC sports, markets, history, and more from the Needlessly Engineered Online Network.",
  alternates: { canonical: "/" },
};

// Show notes are markdown; the card wants a plain sentence or two.
function plainSummary(md: string): string {
  return md.replace(/[#*_>`\[\]]/g, "").replace(/\(https?:[^)]*\)/g, "").replace(/\s+/g, " ").trim();
}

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
    show_tiles: [],
  } as Awaited<ReturnType<typeof getHomeRails>>;
  let dbError: string | null = null;
  // NEON Live runs only while someone is listening; flag it when it is.
  let listening = 0;
  const [railsResult, viewersResult, playedResult] = await Promise.allSettled([
    getHomeRails(sql, email, { tiles: true }),
    activeViewers(sql),
    // The featured box leads with this week's most played shows.
    sql`
      select e.show_id, count(*) as plays
      from episode_plays p join episodes e on e.id = p.episode_id
      where p.day >= date('now', '-7 days')
      group by e.show_id order by plays desc limit 6
    ` as Promise<{ show_id: string }[]>,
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

  // Featured: this week's most played shows, topped up with official ones.
  const byId = new Map([...rails.everything, ...rails.official].map((show) => [show.id, show]));
  const played = playedResult.status === "fulfilled" ? playedResult.value.map((r) => byId.get(r.show_id)) : [];
  const featured = [...played, ...rails.official, ...rails.everything]
    .filter((show, i, all): show is NonNullable<typeof show> => Boolean(show) && all.findIndex((x) => x?.id === show?.id) === i)
    .slice(0, 5);
  // The lead carousel carries every active show: its newest episode, or the
  // show page for a show still waiting on its first one (jimmy, 2026-12-15).
  // The carousel is the full catalogue of official shows (Jimmy, 2026-12-21).
  const carouselTiles: HomeSquareTile[] = (rails.show_tiles ?? []).filter((tile) => tile.is_official).map((tile) => ({
    key: tile.show_id,
    href: showHref(tile.show_id),
    title: tile.episode_title ?? tile.show_title,
    show_title: tile.show_title,
    published_at: tile.published_at,
    image_url: tile.image_url,
  }));
  const carouselEpisodes = rails.fresh_episodes.slice(0, 5);
  // The newest four lead in the New episodes carousel; the rest follow below.
  const newEpisodes = rails.fresh_episodes.slice(0, 4);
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

        {/* NEON TV: the channel (or, once it's made, the onboarding video), framed with a header and an info box. */}
        <section className="blend-navy home-band home-video-band" aria-label="NEON TV">
          <div className="home-wrap home-video">
            <div className="home-video-head">
              <span className="home-section-kicker">NEON TV</span>
              <h2 className="home-video-title">Welcome to NEON</h2>
            </div>
            <div className="home-video-frame">
              <iframe
                src={homeVideoSrc()}
                title="NEON on YouTube"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                loading="lazy"
              />
            </div>
            <div className="home-video-info">
              <p>Type any idea and NEON builds your own podcast: a sample in seconds, a new episode on your schedule.</p>
              <div className="home-video-actions">
                <Link href="/shows/new" className="home-btn">Make your show</Link>
                <a href={YOUTUBE_CHANNEL_URL} className="home-video-yt" target="_blank" rel="noopener noreferrer">Watch on YouTube</a>
              </div>
            </div>
          </div>
        </section>

        {/* Featured: one tall card beside a 2x2 block of squares, on gold (Jimmy's sketch). */}
        {featured.length > 0 ? (
          <section className="blend-gold home-band home-featured-band" aria-label="Featured shows">
            <div className="home-wrap">
              <div className="home-section-head">
                <div>
                  <p className="home-section-kicker">Most played this week</p>
                  <h2>Featured</h2>
                </div>
                <Link href="/browse" className="home-section-more">All shows</Link>
              </div>
              <div className="home-featured">
                {featured.map((show, i) => (
                  <Link href={showHref(show.id)} key={show.id} className={`home-featured-card${i === 0 ? " home-featured-tall" : ""}`}>
                    <Image className="home-featured-art" src={show.image_url} alt="" width={480} height={480} unoptimized />
                    <span className="home-featured-name show-title-text">{show.title}</span>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {/* The newest episodes lead with their square cover art at its natural
            1:1 ratio. The focused cover in the carousel is slightly larger. */}
        {carouselTiles.length > 0 ? (
          <section className="blend-navy home-band home-band-tight home-newest-band" aria-label="Official shows">
            <div className="home-wrap">
              <div className="home-section-head">
                <div>
                  <p className="home-section-kicker">The catalogue</p>
                  <h2>Official NEON shows</h2>
                </div>
                <Link href="/browse" className="home-section-more">See all</Link>
              </div>
              <HomeSquareCarousel episodes={carouselTiles} />
            </div>
          </section>
        ) : null}

        <section className="blend-navy home-network-band" aria-label="Network">
          <div className="home-wrap home-network">
            <Image className="home-network-mark" src="/brand/neon-logo-orbit-still.png" alt="NEON" width={112} height={112} unoptimized />
            <h1 className="home-network-name">Needlessly Engineered Online Network</h1>
          </div>
        </section>

        <Link href="/live" className="live-strip home-live-desk-link">
          <span className="live-strip-title">NEON Live</span>
          <span className="live-strip-go">Open the LIVE desk <span aria-hidden="true">→</span></span>
        </Link>

        {/* A closer look at one show */}
        {wordShow ? (
          <section className="blend-slate home-band home-spotlight-band">
            <div className="home-wrap home-spotlight">
              <h2 className="home-spotlight-title show-title-text">{wordShow.title}</h2>
              <p className="home-spotlight-body description-text">
                {wordShow.description ??
                  `${cadenceLabel(wordShow.cadence, wordShow.air_days)}, ${wordShow.episode_count} episode${wordShow.episode_count === 1 ? "" : "s"} so far.`}
              </p>
              <Link href={showHref(wordShow.id)} className="home-btn">Open {wordShow.title}</Link>
            </div>
          </section>
        ) : null}

        {/* New episodes: a 3x2 carousel, two episodes a page; each row is the
            cover in one square and the title + description across two. */}
        {newEpisodes.length > 0 ? (
          <section className="blend-slate home-band home-new-band" aria-label="New episodes">
            <div className="home-wrap">
              <div className="home-section-head">
                <div>
                  <p className="home-section-kicker">Just aired</p>
                  <h2>New episodes</h2>
                </div>
                <Link href="/browse" className="home-section-more">See all</Link>
              </div>
              <div className="home-new-track">
                {Array.from({ length: Math.ceil(newEpisodes.length / 2) }, (_, page) => (
                  <div className="home-new-page" key={page}>
                    {newEpisodes.slice(page * 2, page * 2 + 2).map((ep) => (
                      <Link href={`/episodes/${ep.id}`} key={ep.id} className="home-new-row">
                        <Image className="home-new-art" src={ep.image_url} alt="" width={320} height={320} unoptimized />
                        <span className="home-new-text">
                          <span className="home-new-show show-title-text">
                            {ep.is_official ? <OfficialBadge size={22} /> : null}
                            {ep.show_title}
                            {ep.published_at ? `, ${shortDate(ep.published_at)}` : ""}
                          </span>
                          <span className="home-new-title episode-title-text">{ep.title}</span>
                          {ep.summary ? <span className="home-new-desc description-text">{plainSummary(ep.summary)}</span> : null}
                        </span>
                      </Link>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {/* From the blog: a 2x2 grid; empty spots say what's coming. */}
        <section className="blend-cream home-band home-blog-band" aria-label="Blog">
          <div className="home-wrap">
            <div className="home-section-head">
              <div>
                <p className="home-section-kicker">From the desk</p>
                <h2>The NEON blog</h2>
              </div>
            </div>
            <div className="home-blog-grid">
              {[0, 1, 2, 3].map((i) => {
                const post = BLOG_POSTS[i];
                return post ? (
                  <Link href={post.href} key={post.href} className="home-blog-card">
                    <span className="home-blog-date">{post.date}</span>
                    <span className="home-blog-title">{post.title}</span>
                    <span className="home-blog-blurb">{post.blurb}</span>
                  </Link>
                ) : (
                  <div key={`soon-${i}`} className="home-blog-card home-blog-soon">
                    <span className="home-blog-title">Coming soon</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Art gallery: portraits and art deco, framed. Frames wait for the art. */}
        <section className="blend-navy home-band home-gallery-band" aria-label="Art gallery">
          <div className="home-wrap">
            <div className="home-section-head">
              <div>
                <p className="home-section-kicker">The NEON collection</p>
                <h2>Art gallery</h2>
              </div>
            </div>
            <div className="home-gallery">
              {(GALLERY.length > 0 ? GALLERY : null)?.map((piece) => (
                <figure key={piece.src} className={`home-gallery-frame home-gallery-${piece.kind}`}>
                  <Image src={piece.src} alt={piece.title} width={480} height={piece.kind === "portrait" ? 640 : 480} unoptimized />
                  <figcaption>{piece.title}</figcaption>
                </figure>
              )) ??
                ["portrait", "deco", "portrait", "deco"].map((kind, i) => (
                  <div key={i} className={`home-gallery-frame home-gallery-${kind} home-gallery-empty`}>
                    <span>{kind === "portrait" ? "Portrait" : "Art deco"} coming soon</span>
                  </div>
                ))}
            </div>
          </div>
        </section>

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
    </div>
  );
}
