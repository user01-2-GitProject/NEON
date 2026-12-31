import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CheckVoices from "@/components/donate/CheckVoices";
import TestNote from "@/components/donate/TestNote";
import { sql } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { folderOf, givenVoices, openReports, toCheck } from "@/lib/voice-donation";
import { donationsAre, personHere } from "@/lib/voice-donation-door";
import "../voice-donation.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Switched off, the page isn't there, and neither is its name.
export const generateMetadata = async (): Promise<Metadata> => ((await donationsAre()) ? { title: "Voices to check | NEON", robots: { index: false, follow: false } } : { robots: { index: false, follow: false } });

export default async function CheckPage() {
  // Anyone else gets the same answer as for a page that isn't there.
  const who = await personHere();
  if (!who?.owner) notFound();
  // A tester checks their own voice, never someone else's.
  const near = <T extends { user_id: string | null }>(all: T[]) => (who.test ? all.filter((d) => d.user_id === who.userId) : all);
  const [donations, reports, given] = await Promise.all([toCheck(sql).then(near), openReports(sql).then(near), givenVoices(sql).then(near)]);
  const signed = new Set(((await sql`select donation_id from donation_agreements where ended_at is null and donation_id in (select id from voice_donations where status = 'waiting')`) as { donation_id: string }[]).map((r) => r.donation_id));
  const waiting = await Promise.all(donations.map(async (d) => ({
    id: d.id, credit: d.credit ?? "", sound: d.sound, limits: d.limits, lines: d.lines.map((l) => l.text), signed: signed.has(d.id),
    words: d.lines.some((l) => l.state === "mismatch") ? "mismatch" as const : d.lines.some((l) => l.state !== "ok") ? "unchecked" as const : "ok" as const,
    copy: Boolean(d.copy_piece) && (await getStorage().listPieces(folderOf(d.id))).some((f) => f.name.startsWith(`${d.copy_piece}_`)),
  })));
  return (
    <main className="container vd">
      {who.test ? <TestNote at="/voices/check" /> : null}
      <section className="panel quick-show vd-panel vd-wide">
        <div className="vd-linehead"><h1>Voices to check</h1><span className="vd-ok">{waiting.length ? `${waiting.length} waiting` : "Nothing waiting"}</span></div>
        <p className="vd-lead">Only NEON sees this page. Nobody can use a voice until you say yes.</p>
        <CheckVoices waiting={waiting} reports={reports} given={given.map((d) => ({ id: d.id, credit: d.credit, signed: d.signed_name, email: d.email, paused: d.status === "paused" }))} />
      </section>
    </main>
  );
}
