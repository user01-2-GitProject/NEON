import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { viewForSession } from "@/lib/view-as-server";
import { countEmailList } from "@/lib/email-list";
import { ADMIN_TIMEZONE, WEEK_DAYS, adminListing, airingTime, scheduleSummary, weekGrid } from "@/lib/admin-schedule";
import { GENRES } from "@/lib/genres";
import { playsLabel } from "@/lib/plays";
import AdminShowRow from "@/components/AdminShowRow";

import "../neon-home.css";
import "./admin.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · NEON", alternates: { canonical: "/admin" }, robots: { index: false } };

type AdminShow = {
  id: string;
  title: string;
  cadence: string;
  schedule_time: string;
  timezone: string;
  air_days: number[] | null;
  next_run_at: string | null;
  is_active: boolean;
  is_public: boolean;
  is_official: boolean;
  genres: string[] | null;
  apple_podcasts_url: string | null;
  spotify_url: string | null;
  /** Narrated in Muse (migration 0013); undefined until it is applied. */
  made_with_muse?: number | boolean | null;
  owner_name: string | null;
  episodes: number;
  last_aired: string | null;
  plays: number;
};

// A stable colour per show for the week grid, so each show reads as one
// stripe across the days like jimmy's schedule sheet.
const COLOUR_COUNT = 12; // .admin-c0 … .admin-c11 in admin.css

function when(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: ADMIN_TIMEZONE, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export default async function AdminPage() {
  const session = await auth();
  if (!session?.user) redirect("/login?next=/admin");
  const view = await viewForSession(session);
  // Admins only. Everyone else gets the ordinary 404, so the page never
  // confirms it exists.
  if (view.role !== "owner" && view.role !== "staff") notFound();

  const shows = (await sql`
    select s.*,
      coalesce(nullif(u.display_name, ''), u.username) as owner_name,
      (select count(*) from episodes e where e.show_id = s.id and e.status = 'published') as episodes,
      (select max(e.published_at) from episodes e where e.show_id = s.id and e.status = 'published') as last_aired,
      (select count(*) from episode_plays p join episodes e on e.id = p.episode_id where e.show_id = s.id) as plays
    from shows s left join users u on u.id = s.user_id
    order by s.is_active desc, lower(s.title)
  `) as AdminShow[];

  const onEmailList = view.role === "owner" ? await countEmailList(sql) : null;

  const colour = new Map(shows.map((show, i) => [show.id, `admin-c${i % COLOUR_COUNT}`]));
  const listings = shows.map(adminListing);
  const grid = weekGrid(listings);
  const usedHours = grid.map((row, hour) => (row.some((cell) => cell.length) ? hour : -1)).filter((h) => h >= 0);
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const muse = new Set(shows.filter((show) => Boolean(show.made_with_muse)).map((show) => show.id));
  const museReady = shows.length === 0 || "made_with_muse" in shows[0];
  const totalPlays = shows.reduce((sum, show) => sum + Number(show.plays || 0), 0);
  const manual = listings.filter((show) => show.cadence === "manual");
  const genreOptions = GENRES.map(({ slug, label }) => ({ slug, label }));

  return (
    <div className="app-shell admin-page">
      <header className="settings-header">
        <Link href="/settings" className="settings-back" aria-label="Back">←</Link>
        <h1 className="settings-title">Admin</h1>
      </header>
      <main className="settings-body admin-body">
        {onEmailList !== null ? (
          <section className="panel">
            <h2>Email list for the next big project</h2>
            <p className="muted">
              {onEmailList === 1 ? "1 person has" : `${onEmailList} people have`} said yes. Download a fresh copy right before every send, so anyone who left is not on it,
              and put each person&apos;s own opt_out_link in their email.
            </p>
            <a href="/api/email-list" className="btn secondary" download>Download the list</a>
          </section>
        ) : null}
        <section className="panel">
          <h2>Network schedule</h2>
          <p className="muted">
            Airings for the next 7 days in Detroit time.
            Faded entries are paused shows. <span className="admin-muse">M</span> marks shows made in Muse. {shows.length} shows · {playsLabel(totalPlays)} counted by NEON.
          </p>
          <div className="admin-grid-wrap">
            <table className="admin-grid">
              <thead>
                <tr>
                  <th scope="col" className="admin-grid-hour">Time</th>
                  {WEEK_DAYS.map((day) => <th scope="col" key={day}>{day}</th>)}
                </tr>
              </thead>
              <tbody>
                {hours.map((hour) => (
                  <tr key={hour} className={usedHours.includes(hour) ? "used" : "empty"}>
                    <th scope="row" className="admin-grid-hour">{airingTime(hour, 0)}</th>
                    {grid[hour].map((cell, day) => (
                      <td key={day}>
                        {cell.map((a) => (
                          <Link
                            key={`${a.showId}-${a.minute}`}
                            href={`/shows/${a.showId}`}
                            className={`admin-airing ${colour.get(a.showId)}${a.paused ? " paused" : ""}`}
                            title={`${a.title} · ${airingTime(a.hour, a.minute)}${a.paused ? " · paused" : ""}`}
                          >
                            {a.minute ? <span className="admin-airing-min">:{String(a.minute).padStart(2, "0")} </span> : null}
                            {a.title}
                            {muse.has(a.showId) ? <span className="admin-muse" aria-label="made in Muse">M</span> : null}
                          </Link>
                        ))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {manual.length ? (
            <p className="muted">Not on the grid (made by hand): {manual.map((s) => s.title).join(", ")}.</p>
          ) : null}
        </section>

        <section className="panel">
          <h2>Shows</h2>
          <p className="muted">Platform links, genres and the NEON-official badge for every show. Changes save to the live show right away.</p>
          <div className="admin-shows">
            {shows.map((show) => (
              <AdminShowRow
                key={show.id}
                genreOptions={genreOptions}
                show={{
                  id: show.id,
                  title: show.title,
                  colour: colour.get(show.id) ?? "admin-c0",
                  schedule: scheduleSummary(adminListing(show)),
                  nextRun: show.is_active && show.cadence !== "manual" ? when(show.next_run_at) : null,
                  active: show.is_active,
                  isPublic: show.is_public,
                  owner: show.owner_name,
                  episodes: Number(show.episodes || 0),
                  lastAired: show.last_aired ? when(show.last_aired) : null,
                  plays: Number(show.plays || 0),
                  official: show.is_official,
                  muse: museReady ? Boolean(show.made_with_muse) : null,
                  genres: Array.isArray(show.genres) ? show.genres : [],
                  apple: show.apple_podcasts_url,
                  spotify: show.spotify_url,
                }}
              />
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
