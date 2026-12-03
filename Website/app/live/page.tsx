import Image from "next/image";
import Link from "next/link";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { getHomeRails, type RailEpisode } from "@/lib/home-rails";
import { listParticipants, listSessions, listTurns, type LiveParticipant, type LiveSession, type LiveTurn } from "@/lib/live";
import { AgentHowTo } from "@/components/LiveSessions";
import LiveAutoRefresh from "@/components/LiveAutoRefresh";

import "../neon-home.css";
import "./live.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Guests can watch this page; joining a room still needs an account.
export default async function LivePage() {
  const session = await auth();
  const signedIn = Boolean(session?.user);

  let sessions: LiveSession[] = [];
  let episodes: RailEpisode[] = [];
  try {
    sessions = await listSessions(sql);
  } catch {
    sessions = [];
  }
  try {
    episodes = (await getHomeRails(sql, null)).fresh_episodes.slice(0, 3);
  } catch {
    episodes = [];
  }

  const onAir = sessions.find((s) => s.status === "live") ?? null;
  const upcoming = sessions.filter((s) => s.status === "scheduled");
  const nextUp = upcoming[0] ?? null;

  let participants: LiveParticipant[] = [];
  let captions: LiveTurn[] = [];
  if (onAir) {
    try {
      participants = await listParticipants(sql, onAir.id);
      captions = (await listTurns(sql, onAir.id, 0)).filter((t) => t.kind !== "system").slice(-3);
    } catch {
      participants = [];
      captions = [];
    }
  }

  const joinHref = (id: string) => (signedIn ? `/live/${id}` : `/login?next=${encodeURIComponent(`/live/${id}`)}`);

  return (
    <div className="app-shell">
      <LiveAutoRefresh />
      <main className="live-page">
        <section className={`live-stage ${onAir ? "is-on-air" : "is-off-air"}`} aria-label="Live viewer">
          <span className={`live-stage-badge${onAir ? " on" : ""}`}>
            <span className="live-stage-dot" aria-hidden="true" /> {onAir ? "ON AIR" : "OFF AIR"}
          </span>

          {onAir ? (
            <div className="live-stage-body">
              <h1 className="live-stage-title">{onAir.title}</h1>
              {participants.length > 0 ? (
                <ul className="live-stage-people" aria-label="In the room">
                  {participants.slice(0, 6).map((p) => (
                    <li key={p.id} className={`live-avatar role-${p.role}${p.away ? " away" : ""}`} title={`${p.display_name} · ${p.role}`}>
                      {p.display_name.slice(0, 1).toUpperCase()}
                    </li>
                  ))}
                  <li className="live-stage-count">{participants.length} in the room</li>
                </ul>
              ) : null}
              <div className="live-captions" aria-live="polite">
                {captions.length === 0 ? (
                  <p className="live-caption muted-light">Waiting for the first words…</p>
                ) : (
                  captions.map((t) => (
                    <p key={t.id} className="live-caption">
                      <strong>{t.participant.display_name}:</strong> {t.text.length > 160 ? `${t.text.slice(0, 160)}…` : t.text}
                    </p>
                  ))
                )}
              </div>
              <Link href={joinHref(onAir.id)} className="live-stage-cta">
                {signedIn ? "Join the room" : "Sign in to join"}
              </Link>
            </div>
          ) : (
            <div className="live-stage-body">
              <div className="live-signal" aria-hidden="true">
                <span /><span /><span /><span /><span /><span /><span />
              </div>
              <h1 className="live-stage-title">NEON Live is off air</h1>
              <p className="live-stage-sub">
                {nextUp ? <>Up next: <strong>{nextUp.title}</strong></> : "No sessions are scheduled yet. Catch up on the latest episodes below."}
              </p>
              {nextUp ? (
                <Link href={joinHref(nextUp.id)} className="live-stage-cta">
                  {signedIn ? "Open the room" : "Sign in to get a seat"}
                </Link>
              ) : episodes[0] ? (
                <Link href={`/shows/${episodes[0].show_id}`} className="live-stage-cta">Listen to the latest episode</Link>
              ) : null}
            </div>
          )}
        </section>

        {upcoming.length > (onAir ? 0 : 1) ? (
          <section className="live-section">
            <h2>Coming up</h2>
            <ul className="live-list">
              {upcoming.slice(onAir ? 0 : 1).map((s) => (
                <li key={s.id}>
                  <Link href={joinHref(s.id)}>{s.title}</Link>
                  <span className="muted">Scheduled</span>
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
                <Link key={e.id} href={`/shows/${e.show_id}`} className="live-catchup-card">
                  <Image src={e.image_url} alt="" width={96} height={96} unoptimized />
                  <span>
                    <strong>{e.title}</strong>
                    <span className="muted">{e.show_title}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {signedIn ? <AgentHowTo /> : null}
      </main>
    </div>
  );
}
