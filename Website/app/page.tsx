import type { Metadata } from "next";
import { Playfair_Display } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { LIVE_COMING_SOON } from "@/lib/live-coming-soon";
import { cadenceLabel } from "@/lib/cadence";
import HomeVideo from "@/components/HomeVideo";
import OfficialBadge from "@/components/OfficialBadge";
import IdeaBox from "@/components/IdeaBox";
import ClipRow from "@/components/ClipRow";
import ClipUpload from "@/components/ClipUpload";
import PlanTiers, { freeLine } from "@/components/PlanTiers";
import HomeSquareCarousel, { type HomeSquareTile } from "@/components/HomeSquareCarousel";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { shortDate } from "@/lib/format-date";
import { getHomeRails } from "@/lib/home-rails";
import { listClips } from "@/lib/clips";
import { showHref } from "@/lib/genres";
import { viewingAsOwner } from "@/lib/view-as-server";
import { activeViewers } from "@/lib/live-channel";
import { getMembershipConfig, publicPlans } from "@/lib/membership";
import { foundingOfferNote, readFoundingCoupon, stripeConfig } from "@/lib/stripe-billing";
import { subscriberEmail } from "@/lib/subscriptions";
import { BLOG_POSTS, GALLERY, YOUTUBE_CHANNEL_URL, homeVideoSrc } from "@/lib/home-media";

import "./neon-home.css";
import "./live/live.css";
import "./studio-home.css";

// The real italic. Without it the browser slants the upright letters instead.
const playfairItalic = Playfair_Display({ subsets: ["latin"], style: "italic", weight: "700" });

// Create, Discover and Discuss in the header's tall capitals. Each word is pinned
// to 0.58 of its natural width, so all three are squeezed alike at every size.
const ROOM_WIDTHS = { CREATE: 102, DISCOVER: 135, DISCUSS: 111 };

function RoomWord({ word }: { word: keyof typeof ROOM_WIDTHS }) {
  const width = ROOM_WIDTHS[word];
  return (
    <svg className="community-word" viewBox={`0 0 ${width} 32`} aria-hidden="true" focusable="false">
      <text x="0" y="31.6" fontSize="44.7" textLength={width} lengthAdjust="spacingAndGlyphs">{word}</text>
    </svg>
  );
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "NEON | Create and discover podcasts",
  description: "Turn your idea into an AI-assisted podcast, publish your show and discover podcasts from the NEON community.",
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
    show_tiles: [],
  } as Awaited<ReturnType<typeof getHomeRails>>;
  let dbError = false;
  // NEON Live runs only while someone is listening; flag it when it is.
  let listening = 0;
  const stripe = stripeConfig();
  const [railsResult, viewersResult, playedResult, membershipResult, foundingResult, clipsResult, ownerResult] = await Promise.allSettled([
    getHomeRails(sql, email, { tiles: true, episodes: 36 }),
    activeViewers(sql),
    // The featured box leads with this week's most played shows.
    sql`
      select e.show_id, count(*) as plays
      from episode_plays p join episodes e on e.id = p.episode_id
      where p.day >= date('now', '-7 days')
      group by e.show_id order by plays desc limit 7
    ` as Promise<{ show_id: string }[]>,
    getMembershipConfig(),
    stripe ? readFoundingCoupon(stripe) : Promise.resolve(null),
    listClips(sql),
    viewingAsOwner(session),
  ]);
  if (railsResult.status === "fulfilled") {
    rails = railsResult.value;
  } else {
    dbError = true;
  }
  if (viewersResult.status === "fulfilled") {
    listening = viewersResult.value;
  }

  const clips = clipsResult.status === "fulfilled" ? clipsResult.value : [];
  const owner = ownerResult.status === "fulfilled" && ownerResult.value;

  // The same settings as /plans, so the two pages never disagree.
  const config = membershipResult.status === "fulfilled" ? membershipResult.value : null;
  const memberships = config && publicPlans(config);
  const founding = foundingResult.status === "fulfilled" ? foundingResult.value : null;
  const foundingNote = memberships
    ? foundingOfferNote(founding, {
      creator: memberships.plans.find((p) => p.id === "creator")?.price_label ?? "$4.99",
      producer: memberships.plans.find((p) => p.id === "producer")?.price_label ?? "$9.99",
    })
    : null;

  // Featured: this week's most played official shows, topped up with the rest.
  const byId = new Map([...rails.everything, ...rails.official].map((show) => [show.id, show]));
  const played = playedResult.status === "fulfilled" ? playedResult.value.map((r) => byId.get(r.show_id)) : [];
  const featured = [...played, ...rails.official]
    .filter((show, i, all): show is NonNullable<typeof show> => Boolean(show?.is_official) && all.findIndex((x) => x?.id === show?.id) === i)
    .slice(0, 6);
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
  // The small white boxes: every show's newest episode, then the next newest
  // ones until four rows are full. Community shows sit in with NEON's own and
  // say so (Jimmy, 2026-12-30).
  const newestPerShow = (rails.show_tiles ?? []).flatMap((tile) => tile.episode_id ? [{
    id: tile.episode_id,
    title: tile.episode_title ?? tile.show_title,
    show_title: tile.show_title,
    published_at: tile.published_at,
    image_url: tile.image_url,
    is_official: tile.is_official,
  }] : []);
  const boxes = [...newestPerShow, ...rails.fresh_episodes]
    .filter((ep, i, all) => all.findIndex((x) => x.id === ep.id) === i)
    .slice(0, 16);
  const officialEpisodes = rails.fresh_episodes.filter((ep) => ep.is_official);
  const carouselEpisodes = officialEpisodes.slice(0, 5);
  const moreEpisodes = officialEpisodes.filter((ep) => !boxes.some((box) => box.id === ep.id)).slice(0, 6);
  const wordShow = rails.your_shows[0] ?? rails.official[0] ?? null;

  return (
    <div className="app-shell">

      <main className="home-feed">
        {dbError ? (
          <div className="blend-cream" style={{ padding: 20 }}>
            <div className="panel">
              <h2>Shows aren&apos;t loading right now</h2>
              <p className="muted">We&apos;re having trouble reaching the shows. Please try again in a bit.</p>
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

        <section className="studio-lead" aria-labelledby="studio-title">
          <div className="studio-inner">
            <div>
              <span className="studio-label">NEON Podcast Studio</span>
              <h1 id="studio-title">Everyone gets a <em className={playfairItalic.className}>microphone.</em></h1>
              <p className="studio-copy">
                Pick a topic and choose your hosts. NEON writes and voices your episode with AI.
                Share it with the community when you’re ready.
              </p>
              <div className="studio-links">
                <a className="studio-link" href="#discover">Discover shows ↓</a>
              </div>
            </div>
            <div className="home-video-info">
              <p className="studio-label">{memberships ? freeLine(memberships) : "Free to start"}</p>
              <IdeaBox signedIn={Boolean(email)} />
            </div>
          </div>
        </section>

        <div id="discover">
          <section className="studio-shelf" aria-labelledby="community-title">
            {/* For screen readers only: the three pictures say it on the page (Jimmy, 2026-12-30). */}
            <h2 id="community-title" className="studio-unseen">Create, discover and discuss</h2>
            <nav className="community-rooms" aria-label="Community">
              <a href="#idea" aria-label="Create a podcast"><RoomWord word="CREATE" /></a>
              <Link href="/browse" aria-label="Discover shows"><RoomWord word="DISCOVER" /></Link>
              <a href="https://needlesslyengineeredonlinenetwork.com/forum" aria-label="Discuss in the Community forum">
                <RoomWord word="DISCUSS" />
              </a>
            </nav>
            {boxes.length > 0 && (
              <>
                <div className="studio-head">
                  <h2>Latest episodes</h2>
                  <Link href="/live" className="studio-link">NEON Live →</Link>
                </div>
                <div className="studio-list">
                  {boxes.map((ep) => (
                    <Link href={`/episodes/${ep.id}`} key={ep.id} className="studio-card">
                      <Image src={ep.image_url} alt="" width={120} height={120} unoptimized />
                      <span>
                        <small>{!ep.is_official && "Community · "}{ep.show_title}{ep.published_at && ` · ${shortDate(ep.published_at)}`}</small>
                        <strong>{ep.title}</strong>
                      </span>
                    </Link>
                  ))}
                </div>
              </>
            )}
            {/* Tall clips, right under the latest episodes (Jimmy, 2027-01-01). */}
            {clips.length > 0 || owner ? (
              <>
                <div className="studio-head clip-head">
                  <h2>Clips</h2>
                </div>
                {clips.length > 0 ? <ClipRow clips={clips} owner={owner} /> : (
                  <p>Only you can see this. Add your own videos, or open an episode and press Make a video clip.</p>
                )}
                {owner ? <ClipUpload /> : null}
              </>
            ) : null}
          </section>
        </div>

        {featured.length > 0 ? (
          <section className="home-featured-band" aria-label="Featured shows: most played this week">
            <div className="home-wrap">
              <div className="home-featured">
                {featured.map((show, i) => (
                  <Link href={showHref(show.id)} key={show.id} className={`home-featured-card${i === 0 ? " home-featured-tall" : ""}`}>
                    <Image className="home-featured-art" src={show.image_url} alt="" width={480} height={480} unoptimized />
                    <span className="home-featured-name">
                      {i === 0 && show.is_official ? <OfficialBadge size={22} /> : null}
                      {show.title}
                    </span>
                  </Link>
                ))}
                <Link href="/5w" className="home-featured-card home-featured-atlas">
                  <Image className="home-featured-art" src="/5w-assets/atlas-globe.webp" alt="" width={480} height={480} unoptimized />
                  <span className="home-featured-name">The 5W Global Atlas</span>
                </Link>
              </div>
            </div>
          </section>
        ) : null}

        <section className="studio-shelf" aria-label="NEON TV">
          <div className="studio-head">
            <h2>NEON TV</h2>
            <a href={YOUTUBE_CHANNEL_URL} className="studio-link" target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a>
          </div>
          <HomeVideo src={homeVideoSrc()} />
        </section>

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
            <p className="home-network-name">Needlessly Engineered Online Network</p>
          </div>
        </section>

        <Link href="/live" className="live-strip home-live-desk-link">
          <span className="live-strip-title">NEON Live</span>
          <span className="live-strip-go">{LIVE_COMING_SOON ? "Music, coming soon" : "Open the LIVE desk"} <span aria-hidden="true">→</span></span>
        </Link>

        {/* A closer look at one show */}
        {wordShow ? (
          <section className="blend-slate home-band home-spotlight-band">
            <div className="home-wrap home-spotlight">
              <h2 className="home-spotlight-title show-title-text">{wordShow.is_official ? <OfficialBadge /> : null}{wordShow.title}</h2>
              <p className="home-spotlight-body description-text">
                {wordShow.description ??
                  `${cadenceLabel(wordShow.cadence, wordShow.air_days)}, ${wordShow.episode_count} episode${wordShow.episode_count === 1 ? "" : "s"} so far.`}
              </p>
              <Link href={showHref(wordShow.id)} className="home-btn">Open {wordShow.title}</Link>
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
                      {ep.title}
                    </span>
                    <span className="home-card-meta show-title-text">
                      {ep.is_official ? <OfficialBadge size={22} /> : null}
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
                        {ep.is_official ? <OfficialBadge size={22} /> : null}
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

        {memberships && <section className="studio-plans" id="memberships" aria-labelledby="membership-title">
          <div className="studio-shelf">
            <h2 id="membership-title">NEON memberships</h2>
            <p>Every plan includes {memberships.plans[0].standard_per_day === 1 ? "one standard episode" : `${memberships.plans[0].standard_per_day} standard episodes`} a day for each show, custom hosts and publishing. <Link href="/plans">See the plans</Link></p>
            <PlanTiers
              memberships={memberships}
              foundingNote={foundingNote}
              action={(plan) => (memberships.on_sale && plan.price_cents && !plan.on_sale ? <p className="plan-action">Coming soon</p> : null)}
            />
          </div>
        </section>}
      </main>
    </div>
  );
}
