import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import ForumThread from "@/components/ForumThread";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { UUID_RE, canModerate, getThread, listReplies } from "@/lib/forum";
import "../forum.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: "Thread | NEON Community", alternates: { canonical: `/forum/${id}` } };
}

type Props = { params: Promise<{ id: string }> };

export default async function ThreadPage({ params }: Props) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const caller = await currentCaller({ session: await auth(), authHeader: null, db: sql });
  const owner = caller ? canModerate(caller) : false;
  const thread = await getThread(sql, id, owner);
  if (!thread) notFound();
  const replies = await listReplies(sql, id, owner);
  return (
    <main className="forum-page">
      <header className="forum-hero">
        <Link className="forum-back" href={`/forum?category=${thread.category}`}>
          ← Message board
        </Link>
        <p className="forum-kicker">NEON · Community</p>
      </header>
      <section className="forum-content">
        <ForumThread thread={thread} replies={replies} viewerId={caller?.userId ?? null} isOwner={owner} />
      </section>
    </main>
  );
}
