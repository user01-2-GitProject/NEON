import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import ForumThreadForm from "@/components/ForumThreadForm";
import "../forum.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "New thread | NEON Community",
  alternates: { canonical: "/forum/new" },
};

export default async function NewThreadPage() {
  const session = await auth();
  if (!session?.user?.email) redirect("/login?next=/forum/new");
  return (
    <main className="forum-page">
      <header className="forum-hero">
        <Link className="forum-back" href="/forum">
          ← Message board
        </Link>
        <p className="forum-kicker">NEON · Community</p>
        <h1>New thread</h1>
      </header>
      <section className="forum-content">
        <ForumThreadForm />
      </section>
    </main>
  );
}
