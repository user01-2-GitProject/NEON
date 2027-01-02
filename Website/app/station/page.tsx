import Link from "next/link";
import { notFound } from "next/navigation";
import StationReview from "@/components/StationReview";
import { sql } from "@/lib/db";
import { stationBots } from "@/lib/machine-jobs";
import { mayUseDesk } from "@/lib/station-door";
import { readDesk } from "@/lib/station-desk";

import "./station.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "The station desk · NEON Live", robots: { index: false } };

/** Where a person hears what the station's bots handed in, and says yes or no. */
export default async function StationPage() {
  if (!(await mayUseDesk())) notFound();
  const [desk, bots] = await Promise.all([readDesk(sql), stationBots(sql)]);
  return (
    <div className="app-shell">
      <main className="sd-page">
        <header className="sd-head">
          <p>Test copy. Nothing here is on the live website.</p>
          <h1>The station desk</h1>
          <p>What your bots hand in waits here. A thumbs up puts it on the station, a thumbs down keeps it off, and your note goes back to the bot that wrote it.</p>
          <Link className="btn" href="/live">Listen to the station</Link>
        </header>
        <StationReview first={{ ...desk, bots }} />
      </main>
    </div>
  );
}
