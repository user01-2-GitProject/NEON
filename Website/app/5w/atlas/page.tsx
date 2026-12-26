import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "@/lib/db";
import type { Show, Episode } from "@/lib/types";
import { publicAudioPath } from "@/lib/catalog";
import "./atlas.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/5w/atlas" },
  title: "The 5W Atlas — Daily News Brief | NEON",
  description:
    "The companion paper to 5W USA and 5W Global: today's headlines answering who, what, when, where, why and how, with the full archive by date.",
  openGraph: {
    title: "The 5W Atlas — Daily News Brief",
    description:
      "Companion paper to the 5W USA and 5W Global podcasts. Today's brief, every day.",
    images: [{ url: "/5w-assets/5w-global.jpg", alt: "The 5W Atlas" }],
  },
};

type Edition = { show: Show; episodes: Episode[] };

function dayKey(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function longDate(value: string): string {
  return new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function lede(episode: Episode): string {
  const text = (episode.description || episode.show_notes || "").replace(/\s+/g, " ").trim();
  return text.length > 320 ? `${text.slice(0, 317)}…` : text;
}

export default async function AtlasPage() {
  let editions: Edition[] = [];
  try {
    const shows = (await sql`
      select id, title, description, cadence, air_days, rss_token, is_official,
             image_url, apple_podcasts_url, spotify_url
      from shows
      where title like '%5W%' and is_active
      order by title desc
    `) as Show[];
    for (const show of shows) {
      const episodes = (await sql`
        select * from episodes
        where show_id = ${show.id} and status = 'published'
        order by published_at desc nulls last, created_at desc
        limit 30
      `) as Episode[];
      editions.push({ show, episodes });
    }
  } catch {
    editions = [];
  }

  const today = editions
    .map((e) => ({ ...e, latest: e.episodes[0] || null }))
    .filter((e) => e.latest);
  const archive = new Map<string, { edition: string; episode: Episode; token: string }[]>();
  for (const { show, episodes } of editions) {
    for (const episode of episodes.slice(1)) {
      const key = dayKey(episode.published_at || episode.created_at);
      if (!key) continue;
      const rows = archive.get(key) || [];
      rows.push({ edition: show.title, episode, token: show.rss_token || "" });
      archive.set(key, rows);
    }
  }
  const archiveDays = [...archive.keys()].sort().reverse();

  return (
    <main className="atlas">
      <header className="atlas-masthead">
        <p className="atlas-kicker">Needlessly Engineered Online Network · Companion Paper</p>
        <h1>The 5W Atlas</h1>
        <p className="atlas-dateline">
          Daily News Brief — {longDate(new Date().toISOString().slice(0, 10))}
        </p>
        <p className="atlas-standfirst">
          Who, what, when, where, why and how — the front page for{" "}
          <Link href="/5w">5W USA and 5W Global</Link>, updated with every edition.
        </p>
      </header>

      {today.length === 0 ? (
        <p className="atlas-empty">Today&apos;s brief is being set. Check back after 5 PM ET.</p>
      ) : (
        <section className="atlas-front">
          {today.map(({ show, latest }) => {
            const src = latest ? publicAudioPath(latest.audio_url, show.rss_token || "") : null;
            return (
              <article key={show.id} className="atlas-lead">
                <p className="atlas-edition">{show.title} · Today&apos;s Edition</p>
                <h2>{latest!.title}</h2>
                <p className="atlas-lede">{lede(latest!)}</p>
                {src ? (
                  <audio
                    controls
                    preload="none"
                    src={`${src}${src.includes("?") ? "&" : "?"}src=web`}
                  />
                ) : null}
              </article>
            );
          })}
        </section>
      )}

      {archiveDays.length > 0 ? (
        <section className="atlas-archive">
          <h2 className="atlas-archive-title">The Archive</h2>
          {archiveDays.map((day) => (
            <div key={day} className="atlas-day">
              <h3>{longDate(day)}</h3>
              {archive.get(day)!.map(({ edition, episode, token }) => {
                const src = publicAudioPath(episode.audio_url, token);
                return (
                  <article key={episode.id} className="atlas-brief">
                    <p className="atlas-edition">{edition}</p>
                    <h4>{episode.title}</h4>
                    <p>{lede(episode)}</p>
                    {src ? (
                      <audio
                        controls
                        preload="none"
                        src={`${src}${src.includes("?") ? "&" : "?"}src=web`}
                      />
                    ) : null}
                  </article>
                );
              })}
            </div>
          ))}
        </section>
      ) : null}

      <footer className="atlas-footer">
        <p>
          The 5W Atlas is the companion paper to the 5W podcasts. Explore the stories on the{" "}
          <Link href="/5w">interactive globe</Link> or read{" "}
          <Link href="/blog/one-shot-atlas">how we one-shot it</Link>.
        </p>
      </footer>
    </main>
  );
}
