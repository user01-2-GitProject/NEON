import { notFound, redirect } from "next/navigation";
import { viewingAsOwner } from "@/lib/view-as-server";
import { canManageOwnShow } from "@/lib/show-access";
import { sql } from "@/lib/db";
import { auth } from "@/auth";
import ShowSpecForm from "@/components/ShowSpecForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { alternates: { canonical: `/shows/${id}/edit` }, robots: { index: false } };
}

// Edit a show: the same questions as a new show, filled in with what the show
// has now. Saving never touches episodes. Saving goes through PUT /api/shows/[id]/spec,
// which lets in owners and the show's maker, and validates like create.
export default async function EditShowPage({ params }: { params: Promise<{ id: string }> }) {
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
        <h1>
          <span className="brand">NEON</span> Podcasts
        </h1>
        <a href={`/shows/${id}`} className="btn secondary">
          ← Back to {rows[0].title}
        </a>
      </header>
      <div className="container">
        <ShowSpecForm editShowId={id} />
      </div>
    </>
  );
}
