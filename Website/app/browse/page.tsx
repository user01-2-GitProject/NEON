import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import AskNeon from "@/components/AskNeon";
import FollowButton from "@/components/FollowButton";
import OfficialBadge from "@/components/OfficialBadge";
import { EXAMPLE_SHOWS, isExampleShow } from "@/lib/example-shows";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format-date";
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
          select s.id, s.title, s.description, s.rss_token, coalesce(s.is_official, false) as is_official, s.genres,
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

  // Sorted by genre (jimmy, 2026-12-15): each show sits under its first genre
  // in the genre bar's order, newest first inside a genre; untagged shows come
  // last. Picking a genre lists every show tagged with it.
  const tagged = shows.map((show) => ({ show, genres: genresForShow(show) }));
  const groups = picked
    ? [{ key: picked.slug, label: picked.heading ?? picked.label, items: tagged.filter((t) => t.genres.some((g) => g.slug === picked.slug)) }]
    : [
        ...GENRES.map((genre) => ({
          key: genre.slug,
          label: genre.heading ?? genre.label,
          items: tagged.filter((t) => t.genres[0]?.slug === genre.slug),
        })),
        { key: "more", label: "More shows", items: tagged.filter((t) => t.genres.length === 0) },
      ].filter((group) => group.items.length > 0);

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
              {groups.length === 0 ? <p className="muted">No shows in this genre yet.</p> : null}
              {groups.map((group) => (
                <section key={group.key} aria-label={group.label}>
                  <h3 className="browse-genre-head">{group.label}</h3>
                  {group.items.map(({ show, genres }) => (
                    <div className="list-item" key={show.id}>
                      <div>
                        <h2 className="show-title-text">
                          {show.is_official ? <OfficialBadge /> : null}
                          {show.title}
                          {isExampleShow(show.id) ? <span className="tag example">Example</span> : null}
                        </h2>
                        {genres.length > 0 ? (
                          <ul className="genre-tags" aria-label="Genres">
                            {genres.map((genre) => (
                              <li key={genre.slug}><Link className="genre-tag" href={`/browse?genre=${genre.slug}`}>{genre.heading ?? genre.label}</Link></li>
                            ))}
                          </ul>
                        ) : null}
                        <p className="muted description-text">{show.description || "No description."}</p>
                        <p className="muted">
                          {Number(show.published_count)} episodes · {formatDate(show.latest_at)}
                        </p>
                        <Link href={`/listen/${show.rss_token}`}>Listen</Link>
                      </div>
                      <FollowButton showId={show.id} initialFollowing={followed.includes(show.id)} />
                    </div>
                  ))}
                </section>
              ))}
            </>
          )}
        </div>
      </div>
    </>
  );
}
