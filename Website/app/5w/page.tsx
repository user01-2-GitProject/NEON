import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "@/lib/db";
import type { Show, Episode } from "@/lib/types";
import { publicAudioPath } from "@/lib/catalog";
import { artworkPath } from "@/lib/cover";
import "./5w.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "5W Global News — NEON",
  description:
    "World news answering who, what, when, where, why and how — with a 3D zoomable globe heat map and AI-voiced podcast editions.",
  openGraph: {
    title: "5W Global News — NEON",
    description: "World news answering who, what, when, where, why and how.",
    images: [{ url: "/5w-assets/5w-global.jpg", alt: "5W Global News" }],
  },
};

function formatDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDuration(seconds: number | null): string | null {
  if (seconds == null || seconds < 0) return null;
  const mins = Math.floor(seconds / 60);
  const secs = String(seconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export default async function FiveWPage() {
  let shows: Show[] = [];
  let unavailable = false;
  try {
    shows = (await sql`
      select id, title, description, cadence, air_days, rss_token, is_official,
             image_url, apple_podcasts_url, spotify_url
      from shows
      where title like '%5W%' and is_active
      order by title
    `) as Show[];
  } catch {
    unavailable = true;
  }

  const globalEdition = shows.find((s) => s.title.includes("Global"));
  const primaryShow = globalEdition || shows[0];

  let latestEpisode: Episode | null = null;
  let latestToken = "";
  const allEpisodes: (Episode & { _show_title: string; _token: string })[] = [];

  for (const show of shows) {
    try {
      const eps = (await sql`
        select * from episodes
        where show_id = ${show.id} and status = 'published'
        order by published_at desc nulls last, created_at desc
        limit 10
      `) as Episode[];

      for (const ep of eps) {
        allEpisodes.push({ ...ep, _show_title: show.title, _token: show.rss_token || "" });
      }

      if (!latestEpisode && eps.length > 0) {
        latestEpisode = eps[0];
        latestToken = show.rss_token || "";
      }
    } catch {
      // show episodes unavailable, continue with others
    }
  }

  allEpisodes.sort((a, b) => {
    const da = a.published_at || a.created_at;
    const db = b.published_at || b.created_at;
    return new Date(db).getTime() - new Date(da).getTime();
  });

  const latestAudioSrc = latestEpisode
    ? publicAudioPath(latestEpisode.audio_url, latestToken)
    : null;

  const coverSrc = primaryShow ? artworkPath(primaryShow) : "/5w-assets/5w-global.jpg";

  const headline = latestEpisode?.title || "5W Global News";
  const fiveWs = parseFiveWs(latestEpisode);

  return (
    <div className="fivew-page">
      {/* Large top bar: title card + widget */}
      <header className="fivew-hero-bar">
        <div className="fivew-hero-inner">
          {/* Title card area */}
          <div className="fivew-title-row">
            <Link href="/" aria-label="NEON home" className="fivew-neon-link">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/5w-assets/neon-black.png" alt="NEON" height={28} />
            </Link>
            <h1 className="fivew-show-title">5W Global News</h1>
            <Link href="/blog/one-shot-atlas" className="fivew-atlas-link">
              How we built the Atlas →
            </Link>
          </div>

          {/* Widget: globe icon (left) + headline & 5Ws (right) + player bar (bottom) */}
          <div className="fivew-card">
            <div className="fivew-card-top">
              <div className="fivew-globe-col">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={coverSrc} alt="5W Globe" className="fivew-globe-img" />
              </div>

              <div className="fivew-headline-col">
                <h2 className="fivew-headline">{headline}</h2>
                <ul className="fivew-answers">
                  <li><span className="fivew-label">w:</span> {fiveWs.who}</li>
                  <li><span className="fivew-label">w:</span> {fiveWs.what}</li>
                  <li><span className="fivew-label">w:</span> {fiveWs.when}</li>
                  <li><span className="fivew-label">w:</span> {fiveWs.where}</li>
                  <li><span className="fivew-label">w:</span> {fiveWs.why}</li>
                  <li><span className="fivew-label">h:</span> {fiveWs.how}</li>
                </ul>
              </div>
            </div>

            {latestEpisode && latestAudioSrc ? (
              <div className="fivew-player-bar">
                <audio
                  controls
                  preload="none"
                  src={`${latestAudioSrc}${latestAudioSrc.includes("?") ? "&" : "?"}src=web`}
                  style={{ width: "100%" }}
                />
              </div>
            ) : (
              <div className="fivew-player-empty">
                First broadcast coming soon — scroll down to explore today&#39;s stories on the globe.
              </div>
            )}
          </div>

          {/* Edition cards inline */}
          {shows.length > 1 ? (
            <div className="fivew-editions-row">
              {shows.map((show) => (
                <div key={show.id} className="fivew-edition-chip">
                  <strong>{show.title.replace("5W News - ", "")}</strong>
                  <span className="muted">Daily</span>
                  {(show.apple_podcasts_url || show.spotify_url) ? (
                    <span className="fivew-chip-links">
                      {show.apple_podcasts_url ? (
                        <a href={show.apple_podcasts_url} target="_blank" rel="noopener noreferrer">Apple</a>
                      ) : null}
                      {show.spotify_url ? (
                        <a href={show.spotify_url} target="_blank" rel="noopener noreferrer">Spotify</a>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </header>

      {/* Full-screen print edition / atlas embedded below */}
      <section className="fivew-atlas-section">
        <iframe
          className="fivew-atlas-iframe"
          src="/5w.html"
          title="The 5W Global Atlas — Interactive Globe"
        />
      </section>

      {/* Recent episodes + blog link */}
      <section className="fivew-below">
        {allEpisodes.length > 0 ? (
          <div className="fivew-recent">
            <h2>Recent Episodes</h2>
            {allEpisodes.slice(0, 6).map((ep) => {
              const src = publicAudioPath(ep.audio_url, ep._token);
              const dur = formatDuration(ep.duration_seconds);
              return (
                <div key={ep.id} className="fivew-ep-row">
                  <div>
                    <strong>{ep.title}</strong>
                    <span className="muted"> · {ep._show_title.replace("5W News - ", "")}</span>
                  </div>
                  <p className="muted" style={{ margin: "2px 0 6px", fontSize: 13 }}>
                    {formatDate(ep.published_at || ep.created_at)}
                    {dur ? ` · ${dur}` : ""}
                  </p>
                  {src ? (
                    <audio
                      controls
                      preload="none"
                      src={`${src}${src.includes("?") ? "&" : "?"}src=web`}
                      style={{ width: "100%" }}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : unavailable ? (
          <p style={{ textAlign: "center", color: "#D9C79A", padding: "24px 16px" }}>
            Show data temporarily unavailable.
          </p>
        ) : null}

        <div className="fivew-blog">
          <Link href="/blog/one-shot-atlas" className="fivew-blog-link">
            <strong>How we one-shot the 5W Atlas</strong>
            Built for the MongoDB Build Lab contest — a 3D globe heat map of world news,
            generated in a single prompt.
          </Link>
        </div>
      </section>
    </div>
  );
}

type FiveWs = { who: string; what: string; when: string; where: string; why: string; how: string };

function parseFiveWs(episode: Episode | null): FiveWs {
  const fallback: FiveWs = {
    who: "World leaders, lawmakers, and the people they affect",
    what: "Today's top stories, rated by severity",
    when: new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }),
    where: "Every continent, mapped on a 3D globe",
    why: "Because the full story needs all five answers",
    how: "AI-voiced daily briefings, USA and Global editions",
  };

  if (!episode?.show_notes) return fallback;

  const notes = episode.show_notes;
  const extract = (label: string): string | null => {
    const re = new RegExp(`(?:^|\\n)\\s*${label}\\s*[:：]\\s*(.+?)(?:\\n|$)`, "i");
    const m = notes.match(re);
    return m ? m[1].trim() : null;
  };

  return {
    who: extract("who") || fallback.who,
    what: extract("what") || fallback.what,
    when: extract("when") || fallback.when,
    where: extract("where") || fallback.where,
    why: extract("why") || fallback.why,
    how: extract("how") || fallback.how,
  };
}
