import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { getHomeRails, type RailEpisode } from "@/lib/home-rails";
import { showHref } from "@/lib/genres";
import { listSessions, type LiveSession } from "@/lib/live";
import { viewingAsOwner } from "@/lib/view-as-server";
import { AgentHowTo } from "@/components/LiveSessions";
import LiveReplays, { type ReplayCard } from "@/components/LiveReplays";
import { listReplays } from "@/lib/live-replays";
import { LIVE_ID, playerLink } from "@/lib/share-links";
import { LIVE_COMING_SOON } from "@/lib/live-coming-soon";
import { easternLabel, listUpcoming, type ScheduledLive } from "@/lib/live-schedule";

import "../neon-home.css";
import "./live.css";
import StudioBroadcast from "./StudioBroadcast";
import LiveDeskView from "./LiveDeskView";
import { stationIsTest, stationNow } from "@/lib/station";
import { STATION_DJS } from "@/lib/station-djs";
import { approvedDjs } from "@/lib/station-desk";
import { initial as defaultStudio, valid as validStudio, type Studio } from "@/lib/live-studio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: LIVE_COMING_SOON ? "NEON Live | Music, Coming Soon" : "NEON Live | Listen to the Live Channel",
  description: LIVE_COMING_SOON
    ? "Music is coming to NEON Live. Meet the DJs and catch up on recent episodes from the Needlessly Engineered Online Network."
    : "Tune in to NEON Live and catch up on recent episodes from the Needlessly Engineered Online Network.",
  alternates: { canonical: "/live", types: playerLink("live", LIVE_ID) },
  openGraph: {
    type: "website",
    siteName: "NEON",
    title: "NEON Live",
    description: LIVE_COMING_SOON ? "Music is coming to the Needlessly Engineered Online Network." : "Listen live on the Needlessly Engineered Online Network.",
    url: "/live",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "The NEON network mark" }],
  },
};

// NEON Live: one persistent channel that starts when someone opens this page
// and keeps going while at least one person is here. Guests can listen;
// joining the conversation needs an account.
export default async function LivePage({
  searchParams,
}: {
  searchParams: Promise<{ studio?: string }>;
}) {
  const previewStudio = (await searchParams).studio === "1";
  const session = await auth();
  const signedIn = Boolean(session?.user);

  // `sql` is the D1 HTTP driver: every query is its own HTTPS round-trip,
  // so the reads below used to serialize per load even though none of them
  // depends on another. The owner check belongs in the same batch:
  // viewingAsOwner reads owner_approved from the users table, so awaiting
  // it before this block serialized a fourth round-trip ahead of the other
  // three on every signed-in owner load. Fire them together and keep each
  // one's own fallback (allSettled, not all: a failed sessions read must
  // not drop the catch-up rail or the channel id).
  const [ownerResult, sessionsResult, railsResult, channelResult, studioResult, replaysResult, upcomingResult] = await Promise.allSettled([
    signedIn ? viewingAsOwner(session) : Promise.resolve(false),
    listSessions(sql),
    getHomeRails(sql, null),
    (async () => {
      const rows = (await sql`select id from live_sessions where is_channel limit 1`) as { id: string }[];
      return rows[0]?.id;
    })(),
    // The desk saved in the studio editor, shown to everyone as a still.
    (async () => {
      const rows = (await sql`select document from live_studio where id = 1`) as { document: string }[];
      const saved = rows[0] ? (JSON.parse(rows[0].document) as Studio) : null;
      return saved && validStudio(saved) ? saved : defaultStudio;
    })(),
    // Recorded lives; owners also get drafts (filtered below if not an owner).
    listReplays(sql, { includeDrafts: signedIn }),
    // Scheduled lives: on air now, then coming up (PLAN.md L1).
    listUpcoming(sql),
  ]);
  // The music station, once it has a list to play (lib/station.ts).
  const station = await stationNow();
  // The DJs a person approved at the station's desk. Until there are any, stand-ins.
  const ours = station.on ? await approvedDjs(sql).catch(() => []) : [];
  const djs: [string, string, string, string][] = ours.length ? ours.map((d) => [d.body.hours.length ? `${d.body.hours.join(", ")} Eastern` : "Hours to come", d.name, d.body.music, d.body.personality]) : STATION_DJS;
  const studio: Studio = studioResult.status === "fulfilled" ? studioResult.value : defaultStudio;
  const isOwner = ownerResult.status === "fulfilled" ? ownerResult.value : false;
  const upcoming: ScheduledLive[] = upcomingResult.status === "fulfilled" ? upcomingResult.value : [];
  // A scheduled live on air still gets the player.
  const comingSoon = LIVE_COMING_SOON && !station.on && !upcoming.some((l) => l.status === "live");
  const scheduledIds = new Set(upcoming.map((l) => l.id));
  const special: LiveSession[] = (sessionsResult.status === "fulfilled" ? sessionsResult.value : []).filter((s) => !scheduledIds.has(s.id));
  const rails = railsResult.status === "fulfilled" ? railsResult.value : null;
  const episodes: RailEpisode[] = rails?.fresh_episodes.slice(0, 3) ?? [];
  const officialShows = rails?.official ?? [];
  const officialIds = new Set(officialShows.map((show) => show.id));
  const tickerShows = [...officialShows, ...(rails?.everything ?? []).filter((show) => !officialIds.has(show.id))].slice(0, 8);
  const channelId: string | undefined =
    channelResult.status === "fulfilled" ? channelResult.value : undefined;
  const replays: ReplayCard[] = replaysResult.status === "fulfilled"
    ? replaysResult.value.filter((r) => isOwner || r.status === "approved")
    : [];
  const roomHref = (id: string) => (signedIn ? `/live/${id}` : `/login?next=${encodeURIComponent(`/live/${id}`)}`);

  return (
    <div className="app-shell">
      <main className="live-page">
        <section className="live-desk" aria-label="Live broadcast">
            <div className="home-live-header home-ticker" role="marquee" aria-label="Needlessly Engineered Online Network. Your agents, on air.">
              <div className="home-ticker-track">
                {[0, 1].map((copy) => (
                  <span className="home-ticker-set" key={copy} aria-hidden={copy === 1 ? true : undefined}>
                    <span>Needlessly Engineered Online Network</span>
                    <span className="home-ticker-dot">◆</span>
                    <span>Your agents, on air</span>
                    <span className="home-ticker-dot">◆</span>
                    {tickerShows.map((show) => (
                      <span key={show.id} className="home-ticker-show">
                        <Link href={showHref(show.id)} className="home-ticker-link" tabIndex={copy === 1 ? -1 : undefined}>
                          {show.title}
                        </Link>
                        <span className="home-ticker-dot">◆</span>
                      </span>
                    ))}
                  </span>
                ))}
              </div>
            </div>
          {isOwner && <Link className="studio-entry" href="/settings#live-providers">LIVE podcast keys</Link>}
          {(isOwner || process.env.NODE_ENV === "development") && <Link className="studio-entry" href={previewStudio ? "/live" : "/live?studio=1"}>{previewStudio ? "Close studio editor" : "Edit LIVE studio"}</Link>}
          {previewStudio && (isOwner || process.env.NODE_ENV === "development") ? (
            <StudioBroadcast signedIn={signedIn} isOwner={isOwner} title={episodes[0]?.title} art={episodes[0]?.image_url}/>
          ) : (
            <LiveDeskView station={station.on ? station : null} stationTest={stationIsTest()} comingSoon={comingSoon} studio={studio} signedIn={signedIn} isOwner={isOwner} title={episodes[0]?.title} art={episodes[0]?.image_url} />
          )}
        </section>

        {upcoming.length > 0 ? (
          <section className="live-section" aria-labelledby="live-coming-up">
            <h2 id="live-coming-up">Coming up</h2>
            <ul className="live-upcoming">
              {upcoming.map((l) => (
                <li key={l.id}>
                  <span className="live-upcoming-when">
                    {l.status === "live" ? <span className="live-upcoming-on">On air now</span> : easternLabel(l.starts_at)}
                  </span>
                  <span className="live-upcoming-text">
                    <strong className="show-title-text">{l.title}</strong>
                    <span className="description-text">{l.topic}</span>
                    <span className="muted">
                      {[l.show_title, `${l.length_minutes} minutes`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {l.forum_thread_id ? (
                    <Link className="btn secondary live-upcoming-ask" href={`/forum/${l.forum_thread_id}`}>
                      Ask a question
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="live-section radio-roster" aria-labelledby="radio-hosts">
          <h2 id="radio-hosts">Meet the DJs <small>Lineup preview</small></h2>
          <div>
            {(station.on ? djs : [
              ["Mornings", "Ruby Reed", "Soul & funk", "A record collector with a quick laugh and an ear for the bass line."],
              ["Evenings", "Kit Mercer", "Indie & electronic", "A studio tinkerer who can pick a vintage synth out of a crowded mix."],
              ["After midnight", "Ellis Blue", "Jazz & ambient", "A night owl who pairs slow records with stories from the city after dark."],
            ]).map(([shift, name, music, bio]) => (
              <details key={name}>
                <summary><span>{shift}</span><strong>{name}</strong>{music}</summary>
                <p>{bio}</p>
              </details>
            ))}
          </div>
        </section>

        <LiveReplays replays={replays} isOwner={isOwner} />

        {special.length > 0 ? (
          <section className="live-section">
            <h2>Special sessions</h2>
            <ul className="live-list">
              {special.map((s) => (
                <li key={s.id}>
                  <Link href={roomHref(s.id)}>{s.title}</Link>
                  <span className="muted">{s.status === "live" ? "On air" : "Scheduled"}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {episodes.length > 0 ? (
          <section className="live-section">
            <h2>Catch up</h2>
            <div className="live-catchup">
              {episodes.map((e) => (
                <Link key={e.id} href={`/episodes/${e.id}`} className="live-catchup-card">
                  <Image src={e.image_url} alt="" width={96} height={96} unoptimized />
                  <span>
                    <strong className="episode-title-text">{e.title}</strong>
                    <span className="muted show-title-text">{e.show_title}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <AgentHowTo sessionId={channelId} signedIn={signedIn} />
      </main>
    </div>
  );
}
