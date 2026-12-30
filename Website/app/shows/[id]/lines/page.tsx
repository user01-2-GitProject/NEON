import { notFound, redirect } from "next/navigation";
import { viewingAsOwner } from "@/lib/view-as-server";
import { canManageOwnShow } from "@/lib/show-access";
import { sql } from "@/lib/db";
import { auth } from "@/auth";
import ShowLines from "@/components/ShowLines";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { alternates: { canonical: `/shows/${id}/lines` }, robots: { index: false } };
}

// Everything NEON chose for a show, as plain lines to change, like or dislike.
// Optional: linked from the show's page and the finished first episode, never
// in the way of the first episode. Older shows have fewer lines here; the rest
// of theirs stays under Edit show.
export default async function ShowLinesPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const owner = await viewingAsOwner(session);
  const { id } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const rows = (await sql`select id, title, user_id from shows where id = ${id}`) as { id: string; title: string; user_id: string | null }[];
  if (!rows[0]) notFound();
  if (!owner && !canManageOwnShow(session, rows[0])) redirect(`/shows/${id}`);

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand">NEON</span> Podcasts
        </div>
        <a href={`/shows/${id}`} className="btn secondary">
          ← Back to {rows[0].title}
        </a>
      </header>
      <div className="container">
        <h1 className="show-lines-title">Change anything about {rows[0].title}</h1>
        <ShowLines showId={id} />
      </div>
    </>
  );
}
