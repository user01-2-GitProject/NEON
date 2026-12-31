import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { viewingAsOwner } from "@/lib/view-as-server";
import { voiceLabel } from "@/lib/voices";
import VoicesStudio from "@/components/VoicesStudio";

import "../neon-home.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = { title: "Voices | NEON", alternates: { canonical: "/voices" }, robots: { index: false } };

export default async function VoicesPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?next=/voices");
  const [rows, owner] = await Promise.all([
    sql`select id, title, voice_id from shows where user_id = ${session.user.id} order by created_at desc` as Promise<
      { id: string; title: string; voice_id: string | null }[]
    >,
    viewingAsOwner(session),
  ]);
  const shows = rows.map((s) => ({
    id: s.id,
    title: s.title,
    voice: s.voice_id,
    voiceLabel: voiceLabel(s.voice_id),
    canEdit: Boolean(owner),
  }));
  return (
    <div className="app-shell">
      <header className="settings-header">
        <Link href="/settings" className="settings-back" aria-label="Back">←</Link>
        <h1 className="settings-title">Voices</h1>
      </header>
      <main className="settings-body square-corners">
        <VoicesStudio shows={shows} />
      </main>
    </div>
  );
}
