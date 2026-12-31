import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import DonatedVoices from "@/components/donate/DonatedVoices";
import TestNote from "@/components/donate/TestNote";
import { sql } from "@/lib/db";
import { library } from "@/lib/voice-donation";
import { donationsAre, personHere } from "@/lib/voice-donation-door";
import "../voice-donation.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Switched off, the page isn't there, and neither is its name.
export const generateMetadata = async (): Promise<Metadata> => ((await donationsAre()) ? { title: "Donated voices | NEON", robots: { index: false, follow: false } } : { robots: { index: false, follow: false } });

export default async function DonatedPage() {
  const mode = await donationsAre();
  const who = await personHere();
  if (!mode || mode === "closing" || (mode === "test" && !who)) notFound();
  if (!who) redirect("/login?next=/voices/donated");
  const [voices, shows] = await Promise.all([
    library(sql, who.test ? who.userId : null),
    sql`select id, title, hosts from shows where user_id = ${who.userId} or (user_id is null and ${who.owner && !who.test}) order by created_at desc limit 100`,
  ]);
  return (
    <main className="container vd">
      {who.test ? <TestNote at="/voices/donated" /> : null}
      <section className="panel quick-show vd-panel vd-wide">
        <div className="vd-linehead"><h1>Donated voices</h1><a href="/voices/donate" className="btn secondary">Donate yours</a></div>
        <p className="vd-lead">Given by NEON members. Pick one for your host.</p>
        <DonatedVoices voices={voices} test={who.test} shows={shows.map((s) => ({ id: s.id, title: s.title, hosts: ((s.hosts ?? []) as { name: string }[]).map((h) => h.name) }))} />
        <p className="muted">Your host is a made-up person. Don&apos;t say or hint that the donor is really speaking. We check every script before a donated voice reads it.</p>
      </section>
    </main>
  );
}
