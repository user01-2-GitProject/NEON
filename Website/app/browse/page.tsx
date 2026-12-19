import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import AskNeon from "@/components/AskNeon";
import FollowButton from "@/components/FollowButton";
import OfficialBadge from "@/components/OfficialBadge";
import { EXAMPLE_SHOWS, isExampleShow } from "@/lib/example-shows";
import { artworkPath } from "@/lib/cover";
import { sql } from "@/lib/db";
import { GENRES, findGenre, genresForShow } from "@/lib/genres";
import { listFollows, subscriberEmail } from "@/lib/subscriptions";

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
  image_url: string | null;
  is_official: boolean;
  published_count: string;
  latest_at: string | null;
  genres: string[] | string | null;
};

export default async function BrowsePage({ searchParams }: { searchParams: Promise<{ genre?: string }> }) {
  const picked = findGenre((await searchParams).genre ?? "");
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
          select s.id, s.title, s.description, s.rss_token, s.image_url, coalesce(s.is_official, false) as is_official, s.genres,
            count(e.id) filter (where e.status = 'published') as published_count,
            max(e.published_at) filter (where e.status = 'published') as latest_at
          from shows s
          left join episodes e on e.show_id = s.id
          where s.is_active
          group by s.id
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

  // The All tab is one A–Z grid of every active show (jimmy, 2026-12-18),
  // including shows that only have drafts so far (jimmy, 2026-12-19). Picking a
  // genre narrows the same grid to the shows tagged with it.
  const tagged = shows
    .map((show) => ({ show, genres: genresForShow(show) }))
    .filter((t) => !picked || t.genres.some((g) => g.slug === picked.slug))
    .sort((a, b) => sortTitle(a.show.title).localeCompare(sortTitle(b.show.title), "en", { numeric: true, sensitivity: "base" }));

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
      </header>

      <div className="container browse-page">
        <div className="panel">
          <h2>Ask NEON</h2>
          {email ? <AskNeon /> : <Link href="/login?next=/browse">Sign in to ask about shows or how NEON works</Link>}
        </div>
        <div className="panel browse-panel">
          <h1 className="browse-grid-head">All shows, A to Z</h1>
          {dbError ? (
            <>
              <p className="muted">We couldn&apos;t load the shows right now. Please try again in a bit.</p>
              <details>
                <summary>Technical details</summary>
                <p className="error">{dbError}</p>
              </details>
            </>
          ) : shows.length === 0 ? (
            <p className="muted">No shows yet.</p>
          ) : (
            <>
              <nav className="genre-tags" aria-label="Sort by genre">
                <Link className={`genre-tag${picked ? "" : " genre-tag-active"}`} href="/browse" aria-current={picked ? undefined : "page"}>All genres</Link>
                {GENRES.map((genre) => (
                  <Link
                    key={genre.slug}
                    className={`genre-tag${picked?.slug === genre.slug ? " genre-tag-active" : ""}`}
                    href={`/browse?genre=${genre.slug}`}
                    aria-current={picked?.slug === genre.slug ? "page" : undefined}
                  >
                    {genre.heading ?? genre.label}
                  </Link>
                ))}
              </nav>
              {tagged.length === 0 ? <p className="muted">No shows in this genre yet.</p> : null}
              <ul className="browse-grid" aria-label={picked ? `${picked.heading ?? picked.label} shows, A to Z` : "All shows, A to Z"}>
                {tagged.map(({ show }) => (
                  <li className="browse-grid-card" key={show.id}>
                    <Link href={`/shows/${show.id}`} className="browse-grid-link">
                      <img className="browse-grid-art" src={artworkPath(show)} alt="" width={300} height={300} loading="lazy" />
                      <div className="browse-grid-overlay">
                        <span className="browse-grid-title show-title-text">
                          {show.is_official ? <OfficialBadge size={16} /> : null}
                          {show.title}
                        </span>
                        <span className="browse-grid-meta">
                          {Number(show.published_count) === 0
                            ? "No episodes yet"
                            : `${Number(show.published_count)} ep${Number(show.published_count) === 1 ? "" : "s"}`}
                          {isExampleShow(show.id) ? <span className="tag example">Example</span> : null}
                        </span>
                      </div>
                    </Link>
                    <div className="browse-grid-actions">
                      <Link href={`/listen/${show.rss_token}`} className="browse-grid-listen">Listen</Link>
                      <FollowButton showId={show.id} initialFollowing={followed.includes(show.id)} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </>
  );
}

// "The Prompt Desk" files under P, the way podcast apps and libraries sort.
function sortTitle(title: string): string {
  return title.trim().replace(/^(the|a|an)\s+/i, "");
}
