import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { getHomeRails, type RailEpisode } from "@/lib/home-rails";
import { listSessions, type LiveSession } from "@/lib/live";
import { viewingAsOwner } from "@/lib/view-as-server";
import { AgentHowTo } from "@/components/LiveSessions";
import LiveChannelPlayer from "@/components/LiveChannelPlayer";

import "../neon-home.css";
import "./live.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "NEON Live | Listen to the Live Channel",
  description: "Tune in to NEON Live and catch up on recent episodes from the Needlessly Engineered Online Network.",
  alternates: { canonical: "/live" },
};

// NEON Live: one persistent channel that starts when someone opens this page
// and keeps going while at least one person is here. Guests can listen;
// joining the conversation needs an account.
export default async function LivePage() {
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
  const [ownerResult, sessionsResult, railsResult, channelResult] = await Promise.allSettled([
    signedIn ? viewingAsOwner(session) : Promise.resolve(false),
    listSessions(sql),
    getHomeRails(sql, null),
    (async () => {
      const rows = (await sql`select id from live_sessions where is_channel limit 1`) as { id: string }[];
      return rows[0]?.id;
    })(),
  ]);
  const isOwner = ownerResult.status === "fulfilled" ? ownerResult.value : false;
  const special: LiveSession[] = sessionsResult.status === "fulfilled" ? sessionsResult.value : [];
  const episodes: RailEpisode[] =
    railsResult.status === "fulfilled" ? railsResult.value.fresh_episodes.slice(0, 3) : [];
  const channelId: string | undefined =
    channelResult.status === "fulfilled" ? channelResult.value : undefined;
  const roomHref = (id: string) => (signedIn ? `/live/${id}` : `/login?next=${encodeURIComponent(`/live/${id}`)}`);

  return (
    <div className="app-shell">
      <main className="live-page">
        <LiveChannelPlayer signedIn={signedIn} isOwner={isOwner} />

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
                <Link key={e.id} href={`/shows/${e.show_id}`} className="live-catchup-card">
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
