import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { CATEGORIES, categoryLabel, listThreads } from "@/lib/forum";
import { shortDate } from "@/lib/format-date";
import { viewingAsOwner } from "@/lib/view-as-server";
import "./forum.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Community Forum | NEON",
  description: "Talk about NEON shows, episodes and ideas on the community message board.",
  alternates: { canonical: "/forum" },
};

export default async function ForumPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const wanted = (await searchParams).category;
  const picked = CATEGORIES.find((c) => c.slug === wanted)?.slug;
  const session = await auth();
  const signedIn = Boolean(session?.user?.email);
  // jimmy, Matt and the agents they ask can schedule a live (PLAN.md L1).
  const canSchedule = signedIn && (await viewingAsOwner(session).catch(() => false));
  let threads: Awaited<ReturnType<typeof listThreads>> = [];
  let dbError: string | null = null;
  try {
    threads = await listThreads(sql, picked);
  } catch (err) {
    dbError = err instanceof Error ? err.message : String(err);
  }

  return (
    <main className="forum-page">
      <header className="forum-hero">
        <p className="forum-kicker">NEON · Community</p>
        <h1>Message board</h1>
        <p>Talk about shows, episodes and ideas with the NEON community.</p>
        <Link className="forum-btn" href={signedIn ? "/forum/new" : "/login?next=/forum/new"}>
          {signedIn ? "New thread" : "Sign in to post"}
        </Link>
        {canSchedule ? (
          <Link className="forum-btn forum-live-btn" href="/forum/live/new">
            Schedule a live
          </Link>
        ) : null}
      </header>
      <section className="forum-content">
        <nav className="forum-tabs" aria-label="Categories">
          <Link className={`genre-tag${picked ? "" : " genre-tag-active"}`} href="/forum" aria-current={picked ? undefined : "page"}>
            All
          </Link>
          {CATEGORIES.map((c) => (
            <Link
              key={c.slug}
              className={`genre-tag${picked === c.slug ? " genre-tag-active" : ""}`}
              href={`/forum?category=${c.slug}`}
              aria-current={picked === c.slug ? "page" : undefined}
            >
              {c.label}
            </Link>
          ))}
        </nav>
        {dbError ? (
          <p className="forum-empty">The message board isn&apos;t loading right now. Please try again in a bit.</p>
        ) : threads.length === 0 ? (
          <p className="forum-empty">No threads here yet. Start the first conversation.</p>
        ) : (
          <ul className="forum-list" aria-label="Threads">
            {threads.map((t) => (
              <li className="forum-row" key={t.id}>
                <Link className="forum-row-title" href={`/forum/${t.id}`}>
                  {t.pinned ? <span className="forum-tag">Pinned</span> : null}
                  {t.title}
                </Link>
                <p className="forum-row-meta">
                  {categoryLabel(t.category)} · {t.author} · {shortDate(t.updated_at ?? t.created_at)} · {t.reply_count}{" "}
                  {t.reply_count === 1 ? "reply" : "replies"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
