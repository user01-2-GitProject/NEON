import Link from "next/link";
import { auth } from "@/auth";
import OfficialBadge from "@/components/OfficialBadge";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format-date";
import { subscriberEmail } from "@/lib/subscriptions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = { title: "Subscriptions | NEON", alternates: { canonical: "/subscriptions" }, robots: { index: false } };

type FollowedEpisode = {
  id: string;
  title: string;
  published_at: string | null;
  show_title: string;
  show_is_official: boolean;
  rss_token: string;
};

type MyShow = {
  is_official: boolean;
  id: string;
  title: string;
  description: string;
  created_at: string;
};

export default async function SubscriptionsPage() {
  const email = subscriberEmail(await auth());
  let episodes: FollowedEpisode[] = [];
  let shows: MyShow[] = [];
  let dbError: string | null = null;
  try {
    if (email) {
      // The followed-episodes and my-shows reads only depend on the email,
      // never on each other — and each `sql` call is its own round-trip —
      // so fire them together instead of paying one round-trip per query.
      // Promise.all (not allSettled) keeps the existing failure semantics:
      // either read failing still lands in the catch below with both lists
      // empty, exactly as the sequential version rendered on error.
      [episodes, shows] = await Promise.all([
        (async () =>
          (await sql`
            select e.id, e.title, e.published_at, s.title as show_title,
              coalesce(s.is_official, false) as show_is_official, s.rss_token
            from episodes e
            join shows s on s.id = e.show_id
            join subscriptions sub on sub.show_id = s.id
            where sub.subscriber_email = ${email} and e.status = 'published'
            order by e.published_at desc nulls last, e.created_at desc
            limit 100
          `) as FollowedEpisode[])(),
        (async () =>
          (await sql`
            select id, title, description, created_at, is_official
            from shows
            where user_id = (select id from users where email = ${email} limit 1)
            order by created_at desc
          `) as MyShow[])(),
      ]);
    }
  } catch (err) {
    dbError = err instanceof Error ? err.message : String(err);
  }

  return (
    <>
      <header className="topbar">
        <h1>
          <Link href="/"><span className="brand">NEON</span> Podcasts</Link>
        </h1>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Link href="/browse" className="btn secondary">Browse</Link>
          <Link href="/subscriptions" className="btn secondary">Following</Link>
        </div>
      </header>

      <div className="container">
        <div className="panel">
          <h2>Library</h2>
          {email ? (
            <>
              <p className="muted">{email}</p>
              <h3>Favorites</h3>
              {dbError ? (
                <>
                  <p className="muted">We couldn&apos;t load your library right now. Please try again in a bit.</p>
                  <details>
                    <summary>Technical details</summary>
                    <p className="error">{dbError}</p>
                  </details>
                </>
              ) : episodes.length === 0 ? (
                <>
                  <p className="muted">You&apos;re not following any shows yet.</p>
                  <Link href="/browse" className="btn">Browse shows</Link>
                </>
              ) : (
                episodes.map((episode) => (
                  <div className="list-item" key={episode.id}>
                    <div>
                      <Link href={`/listen/${episode.rss_token}`} className="episode-title-text" style={{ fontWeight: 600 }}>
                        {episode.title}
                      </Link>
                      <div className="muted">
                        {episode.show_is_official ? <OfficialBadge size={22} /> : null}
                        <span className="show-title-text">{episode.show_title}</span> · {formatDate(episode.published_at)}
                      </div>
                    </div>
                  </div>
                ))
              )}
              <h3 style={{ marginTop: 28 }}>My Shows</h3>
              {shows.length === 0 ? (
                <>
                  <p className="muted">You haven&apos;t created a show yet.</p>
                  <Link href="/shows/new" className="btn">Create a show</Link>
                </>
              ) : (
                shows.map((show) => (
                  <div className="list-item" key={show.id}>
                    <div>
                      <Link href={`/shows/${show.id}`} className="show-title-text" style={{ fontWeight: 600 }}>{show.is_official ? <OfficialBadge size={22} /> : null}{show.title}</Link>
                      <div className="muted description-text">{show.description || "No description."}</div>
                    </div>
                    <Link href={`/shows/${show.id}/edit`} className="btn secondary">Edit</Link>
                  </div>
                ))
              )}
            </>
          ) : (
            <>
              <p className="muted">Sign in to follow shows and keep track of new episodes.</p>
              <Link href="/login?next=%2Fsubscriptions" className="btn primary" style={{ marginTop: 8 }}>Sign in with Google</Link>
              <p className="muted" style={{ marginTop: 16 }}>or</p>
              <Link href="/browse" className="btn secondary" style={{ marginTop: 8 }}>Browse shows first</Link>
            </>
          )}
        </div>
      </div>
    </>
  );
}
