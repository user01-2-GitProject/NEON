import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { CATEGORIES, PAGE_SIZE, SEARCH_MAX, canModerate, categoryLabel, listThreads } from "@/lib/forum";
import { shortDate } from "@/lib/format-date";
import "./forum.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Community Forum | NEON",
  description: "Talk about NEON shows, episodes and ideas on the community message board.",
  alternates: { canonical: "/forum" },
};

type Search = { category?: string; q?: string; page?: string; mine?: string; hidden?: string };

function forumHref(p: { category?: string; q?: string; page?: number; mine?: boolean; hidden?: boolean }): string {
  const params = new URLSearchParams();
  if (p.category) params.set("category", p.category);
  if (p.q) params.set("q", p.q);
  if (p.page && p.page > 1) params.set("page", String(p.page));
  if (p.mine) params.set("mine", "1");
  if (p.hidden) params.set("hidden", "1");
  const qs = params.toString();
  return qs ? `/forum?${qs}` : "/forum";
}

export default async function ForumPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const picked = CATEGORIES.find((c) => c.slug === sp.category)?.slug;
  const q = (sp.q ?? "").trim().slice(0, SEARCH_MAX);
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const session = await auth();
  const signedIn = Boolean(session?.user?.email);
  const caller = await currentCaller({ session, authHeader: null, db: sql });
  const owner = caller ? canModerate(caller) : false;
  const mine = Boolean(caller && sp.mine === "1");
  const showHidden = owner && sp.hidden === "1";
  let threads: Awaited<ReturnType<typeof listThreads>> = [];
  let dbError = false;
  try {
    threads = await listThreads(sql, picked, {
      includeHidden: showHidden,
      search: q || undefined,
      limit: PAGE_SIZE + 1,
      offset: (page - 1) * PAGE_SIZE,
      mineUserId: mine && caller ? caller.userId : undefined,
    });
  } catch (err) {
    sanitizeError(err, "forum");
    dbError = true;
  }
  const hasMore = threads.length > PAGE_SIZE;
  if (hasMore) threads = threads.slice(0, PAGE_SIZE);
  const keep = { category: picked, q: q || undefined, mine, hidden: showHidden };

  return (
    <main className="forum-page">
      <header className="forum-hero">
        <p className="forum-kicker">NEON · Community</p>
        <h1>Message board</h1>
        <p>Talk about shows, episodes and ideas with the NEON community.</p>
        <div className="forum-hero-actions">
          <Link className="forum-btn" href={signedIn ? "/forum/new" : "/login?next=/forum/new"}>
            {signedIn ? "New thread" : "Sign in to post"}
          </Link>
          {signedIn ? (
            <Link className={`forum-btn forum-btn-ghost${mine ? " is-on" : ""}`} href={forumHref({ ...keep, mine: !mine, page: 1 })} aria-current={mine ? "page" : undefined}>
              {mine ? "All posts" : "Your posts"}
            </Link>
          ) : null}
          {owner ? (
            <Link className={`forum-btn forum-btn-ghost${showHidden ? " is-on" : ""}`} href={forumHref({ ...keep, hidden: !showHidden, page: 1 })} aria-current={showHidden ? "page" : undefined}>
              {showHidden ? "Hide hidden" : "Show hidden"}
            </Link>
          ) : null}
        </div>
      </header>
      <section className="forum-content">
        <form className="forum-search" action="/forum" method="get" role="search">
          {picked ? <input type="hidden" name="category" value={picked} /> : null}
          {mine ? <input type="hidden" name="mine" value="1" /> : null}
          {showHidden ? <input type="hidden" name="hidden" value="1" /> : null}
          <input type="search" name="q" defaultValue={q} placeholder="Search posts" aria-label="Search posts" maxLength={SEARCH_MAX} />
          <button type="submit">Search</button>
        </form>
        <nav className="forum-tabs" aria-label="Categories">
          <Link className={`genre-tag${picked ? "" : " genre-tag-active"}`} href={forumHref({ ...keep, category: undefined, page: 1 })} aria-current={picked ? undefined : "page"}>
            All
          </Link>
          {CATEGORIES.map((c) => (
            <Link
              key={c.slug}
              className={`genre-tag${picked === c.slug ? " genre-tag-active" : ""}`}
              href={forumHref({ ...keep, category: c.slug, page: 1 })}
              aria-current={picked === c.slug ? "page" : undefined}
            >
              {c.label}
            </Link>
          ))}
        </nav>
        {dbError ? (
          <p className="forum-empty">The message board isn&apos;t loading right now. Please try again in a bit.</p>
        ) : threads.length === 0 ? (
          <p className="forum-empty">
            {q
              ? `No posts match “${q}”.`
              : mine
                ? "You have no posts yet. Start a thread or reply to one."
                : page > 1
                  ? "No more threads on this page."
                  : "No threads here yet. Start the first conversation."}
          </p>
        ) : (
          <ul className="forum-list" aria-label="Threads">
            {threads.map((t) => (
              <li className="forum-row" key={t.id}>
                <Link className="forum-row-title" href={`/forum/${t.id}`}>
                  {t.hidden ? <span className="forum-tag forum-tag-muted">Hidden</span> : null}
                  {t.pinned ? <span className="forum-tag">Pinned</span> : null}
                  {owner && t.reported ? <span className="forum-tag">Reported</span> : null}
                  {t.new_replies ? <span className="forum-tag">New replies</span> : null}
                  {t.title}
                </Link>
                <p className="forum-row-meta">
                  {categoryLabel(t.category)} · {t.author} · {shortDate(t.last_activity_at ?? t.updated_at ?? t.created_at)} · {t.reply_count}{" "}
                  {t.reply_count === 1 ? "reply" : "replies"}
                </p>
              </li>
            ))}
          </ul>
        )}
        {page > 1 || hasMore ? (
          <nav className="forum-pager" aria-label="Pages">
            {page > 1 ? (
              <Link className="forum-btn forum-btn-ghost" href={forumHref({ ...keep, page: page - 1 })}>
                Previous
              </Link>
            ) : null}
            {hasMore ? (
              <Link className="forum-btn forum-btn-ghost" href={forumHref({ ...keep, page: page + 1 })}>
                Next
              </Link>
            ) : null}
          </nav>
        ) : null}
      </section>
    </main>
  );
}
