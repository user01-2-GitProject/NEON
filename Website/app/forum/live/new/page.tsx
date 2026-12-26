import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { viewingAsOwner } from "@/lib/view-as-server";
import ScheduleLiveForm from "@/components/ScheduleLiveForm";
import { LIVE_TIME_ZONE } from "@/lib/live-schedule";
import "../../forum.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Schedule a live | NEON Community",
  alternates: { canonical: "/forum/live/new" },
};

// Only jimmy, Matt (owners) and the agents they ask can schedule a live.
export default async function ScheduleLivePage() {
  const session = await auth();
  if (!session?.user?.email) redirect("/login?next=/forum/live/new");
  if (!(await viewingAsOwner(session))) redirect("/forum?category=live");
  const shows = (await sql`
    select id, title from shows where is_official = 1 and is_active = 1 order by title limit 50
  `.catch(() => [])) as { id: string; title: string }[];
  const today = new Date().toLocaleDateString("en-CA", { timeZone: LIVE_TIME_ZONE });
  return (
    <main className="forum-page">
      <header className="forum-hero">
        <Link className="forum-back" href="/forum?category=live">
          ← Message board
        </Link>
        <p className="forum-kicker">NEON · Live</p>
        <h1>Schedule a live</h1>
      </header>
      <section className="forum-content">
        <ScheduleLiveForm shows={shows} today={today} />
      </section>
    </main>
  );
}
