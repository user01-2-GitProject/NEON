import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { viewForSession } from "@/lib/view-as-server";
import { countEmailList } from "@/lib/email-list";
import { ADMIN_TIMEZONE, WEEK_DAYS, adminListing, airingTime, scheduleSummary, weekGrid } from "@/lib/admin-schedule";
import { GENRES } from "@/lib/genres";
import { playsLabel } from "@/lib/plays";
import { getMembershipConfig } from "@/lib/membership";
import { TIERS } from "@/lib/membership-plans";
import { PLAN_NAMES, type Plan } from "@/lib/plans";
import AdminShowRow from "@/components/AdminShowRow";
import AdminUserPlan from "@/components/AdminUserPlan";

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

type AdminUser = {
  id: string;
  email: string | null;
  display_name: string | null;
  username: string | null;
  role: string;
  owner_approved: boolean;
  created_at: string;
  plan: string;
  show_count: number;
};

type SiteStats = {
  users: number;
  owners: number;
  subscribers: number;
  bySub: string;
  shows: number;
  activeShows: number;
  episodes: number;
  totalPlays: number;
};

const SERVICE_ACCOUNTS: { name: string; what: string; url: string }[] = [
  { name: "Cloudflare", what: "Hosting, D1 database, R2 storage, Workers, Queues, Email", url: "https://dash.cloudflare.com/e67e83b7bfef8bed7cfb691b9c9421fc" },
  { name: "Stripe", what: "Subscriptions and payments (the paid plans)", url: "https://dashboard.stripe.com" },
  { name: "GitHub", what: "Source code, CI/CD auto-deploy", url: "https://github.com/user01-2-GitProject/NEON" },
  { name: "Google Cloud", what: "Google Sign-In (OAuth)", url: "https://console.cloud.google.com" },
  { name: "OpenRouter", what: "AI models for script writing", url: "https://openrouter.ai/settings/keys" },
  { name: "Domain", what: "needlesslyengineeredonlinenetwork.com", url: "https://dash.cloudflare.com/e67e83b7bfef8bed7cfb691b9c9421fc/needlesslyengineeredonlinenetwork.com" },
  { name: "Google Play", what: "Android app distribution (pending org review)", url: "https://play.google.com/console" },
];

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

  // --- User accounts ---
  // The plans in force: the memberships once they are switched on.
  const memberships = await getMembershipConfig();
  const plans = memberships.live
    ? TIERS.map((tier) => ({ value: tier as string, label: memberships.plans[tier].name }))
    : (Object.keys(PLAN_NAMES) as Plan[]).map((p) => ({ value: p as string, label: PLAN_NAMES[p] }));
  const users = (await sql`
    select u.id, u.email, u.display_name, u.username, u.role, u.owner_approved, u.created_at,
      case
        when ${memberships.live} then coalesce(
          (select ss.tier from stripe_subscriptions ss where ss.user_id = u.id and ss.tier is not null and ss.status in ('active','trialing','past_due') order by ss.created_at desc limit 1),
          u.membership, case when u.is_subscriber or u.is_lights then 'creator' else 'listener' end)
        when exists (select 1 from stripe_subscriptions ss where ss.user_id = u.id and ss.plan = 'glow' and ss.status in ('active','trialing')) then 'glow'
        when exists (select 1 from stripe_subscriptions ss where ss.user_id = u.id and ss.plan = 'light' and ss.status in ('active','trialing')) then 'light'
        else 'free'
      end as plan,
      (select count(*) from shows s2 where s2.user_id = u.id) as show_count
    from users u order by u.created_at desc
  `) as AdminUser[];

  const stats: SiteStats = {
    users: users.length,
    owners: users.filter((u) => u.role === "owner" && u.owner_approved).length,
    subscribers: users.filter((u) => u.plan !== plans[0].value).length,
    bySub: plans.slice(1).map((p) => `${users.filter((u) => u.plan === p.value).length} ${p.label.replace("NEON ", "")}`).join(" · "),
    shows: shows.length,
    activeShows: shows.filter((s) => s.is_active).length,
    episodes: shows.reduce((sum, s) => sum + Number(s.episodes || 0), 0),
    totalPlays: shows.reduce((sum, s) => sum + Number(s.plays || 0), 0),
  };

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
          <h2>Site stats</h2>
          <dl className="admin-facts">
            <div><dt>Users</dt><dd>{stats.users}</dd></div>
            <div><dt>Owners</dt><dd>{stats.owners}</dd></div>
            <div><dt>Subscribers</dt><dd>{stats.subscribers} ({stats.bySub})</dd></div>
            <div><dt>Shows</dt><dd>{stats.shows} ({stats.activeShows} active)</dd></div>
            <div><dt>Episodes</dt><dd>{stats.episodes}</dd></div>
            <div><dt>Total plays</dt><dd>{playsLabel(stats.totalPlays)}</dd></div>
          </dl>
        </section>

        {view.role === "owner" ? (
        <section className="panel">
          <h2>User accounts</h2>
          <p className="muted">{users.length} registered {users.length === 1 ? "user" : "users"}.</p>
          <div className="admin-users-table-wrap">
            <table className="admin-users-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Plan</th>
                  <th>Shows</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="admin-user-name">{u.display_name || u.username || "—"}</td>
                    <td className="admin-user-email">{u.email || "—"}</td>
                    <td>
                      {u.role === "owner" && u.owner_approved ? (
                        <span className="admin-chip">Owner</span>
                      ) : u.role === "owner" ? (
                        <span className="admin-chip warn">Pending owner</span>
                      ) : (
                        "Member"
                      )}
                    </td>
                    <td><AdminUserPlan userId={u.id} current={u.plan} plans={plans} /></td>
                    <td>{u.show_count}</td>
                    <td className="admin-user-date">{new Intl.DateTimeFormat("en-US", { timeZone: ADMIN_TIMEZONE, month: "short", day: "numeric", year: "numeric" }).format(new Date(u.created_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        ) : null}

        <section className="panel">
          <h2>Service accounts</h2>
          <p className="muted">External services NEON uses. Links go to each dashboard (no keys shown here).</p>
          <div className="admin-services">
            {SERVICE_ACCOUNTS.map((svc) => (
              <div key={svc.name} className="admin-service-row">
                <strong>{svc.name}</strong>
                <span className="muted">{svc.what}</span>
                <a href={svc.url} target="_blank" rel="noopener noreferrer" className="btn secondary small">Dashboard ↗</a>
              </div>
            ))}
          </div>
        </section>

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
