import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import ForumThread from "@/components/ForumThread";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { UUID_RE, canModerate, getThread, listReplies, markThreadSeen } from "@/lib/forum";
import "../forum.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (!UUID_RE.test(id)) return { title: "Thread | NEON Community" };
  const thread = await getThread(sql, id).catch(() => null);
  if (!thread) return { title: "Thread | NEON Community" };
  const description = thread.body.replace(/\s+/g, " ").trim().slice(0, 160);
  return {
    title: `${thread.title} | NEON Community`,
    description,
    alternates: { canonical: `/forum/${thread.id}` },
    openGraph: { title: thread.title, description, type: "article" },
  };
}

export default async function ThreadPage({ params }: Props) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const caller = await currentCaller({ session: await auth(), authHeader: null, db: sql });
  const owner = caller ? canModerate(caller) : false;
  const thread = await getThread(sql, id, owner);
  if (!thread) notFound();
  if (caller) {
    await markThreadSeen(sql, caller.userId, id).catch((err) => sanitizeError(err, "forum seen"));
  }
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
