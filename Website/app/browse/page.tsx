import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import AskNeon from "@/components/AskNeon";
import FollowButton from "@/components/FollowButton";
import OfficialBadge from "@/components/OfficialBadge";
import { EXAMPLE_SHOWS, isExampleShow } from "@/lib/example-shows";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format-date";
import { listFollows, subscriberEmail } from "@/lib/subscriptions";
import ThemeToggle from "@/components/ThemeToggle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Browse Podcasts | NEON",
  description: "Explore NEON’s podcast lineup and find the latest episodes in news, sports, markets, true crime, and more.",
  alternates: { canonical: "/browse" },
};

type BrowseShow = {
  id: string;
  title: string;
  description: string;
  rss_token: string;
  is_official: boolean;
  published_count: string;
  latest_at: string | null;
};

export default async function BrowsePage() {
  const email = subscriberEmail(await auth());
  let shows: BrowseShow[] = [];
  let followed: string[] = [];
  let dbError: string | null = null;
  try {
    // `sql` is the D1 HTTP driver: every query is its own HTTPS round-trip,
    // so the show list and the follow list used to serialize two round-trips
    // per load even though neither depends on the other. Fire them together;
    // Promise.all (not allSettled) keeps the existing failure semantics —
    // either read failing still shows the page-level error.
    const [loadedShows, loadedFollowed] = await Promise.all([
      (async () =>
        (await sql`
          select s.id, s.title, s.description, s.rss_token, coalesce(s.is_official, false) as is_official,
            count(e.id) filter (where e.status = 'published') as published_count,
            max(e.published_at) as latest_at
          from shows s
          left join episodes e on e.show_id = s.id
          where s.is_active
          group by s.id
          having count(e.id) filter (where e.status = 'published') > 0
          order by case s.id
            when ${EXAMPLE_SHOWS[0].id} then 0
            when ${EXAMPLE_SHOWS[1].id} then 1
            else 2
          end, latest_at desc nulls last
        `) as BrowseShow[])(),
      email ? listFollows(sql, email) : Promise.resolve([] as string[]),
    ]);
    shows = loadedShows;
    followed = loadedFollowed;
  } catch (err) {
    dbError = err instanceof Error ? err.message : String(err);
  }

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <Link href="/"><span className="brand">NEON</span> Podcasts</Link>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Link href="/browse" className="btn secondary">Browse</Link>
          <Link href="/subscriptions" className="btn secondary">Following</Link>
        </div>
        <ThemeToggle />
      </header>

      <div className="container">
        <div className="panel">
          <h1>Ask NEON</h1>
          {email ? <AskNeon /> : <Link href="/login?next=/browse">Sign in to ask about shows or how NEON works</Link>}
        </div>
        <div className="panel">
          <h2>Browse shows</h2>
          {dbError ? (
            <>
              <p className="muted">We couldn&apos;t load the shows right now. Please try again in a bit.</p>
              <details>
                <summary>Technical details</summary>
                <p className="error">{dbError}</p>
              </details>
            </>
          ) : shows.length === 0 ? (
            <p className="muted">No shows have published episodes yet.</p>
          ) : (
            shows.map((show) => (
              <div className="list-item" key={show.id}>
                <div>
                  <h2 className="show-title-text">
                    {show.is_official ? <OfficialBadge /> : null}
                    {show.title}
                    {isExampleShow(show.id) ? <span className="tag example">Example</span> : null}
                  </h2>
                  <p className="muted description-text">{show.description || "No description."}</p>
                  <p className="muted">
                    {Number(show.published_count)} episodes · {formatDate(show.latest_at)}
                  </p>
                  <Link href={`/listen/${show.rss_token}`}>Listen</Link>
                </div>
                <FollowButton showId={show.id} initialFollowing={followed.includes(show.id)} />
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
