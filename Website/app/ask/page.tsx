import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import AskNeon from "@/components/AskNeon";
import "../[show]/genre.css";
import { subscriberEmail } from "@/lib/subscriptions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ask NEON",
  description: "Ask about a NEON podcast, or how to use NEON.",
  alternates: { canonical: "/ask" },
};

// Ask NEON's own page, opened from the bottom bar. Jimmy (2026-12-24): the
// bottom bar is the only way in, so don't put this box back on the All page.
export default async function AskPage() {
  const email = subscriberEmail(await auth());
  return (
    <main className="genre-page ask-page" data-desk="all">
      <header className="genre-hero">
        <div className="genre-hero-copy">
          <p className="genre-kicker">NEON · Help</p>
          <h1>Ask NEON</h1>
          <p>Find a show, or get a hand making one.</p>
        </div>
      </header>
      <section className="genre-content">
        <div className="panel">
          {email ? <AskNeon /> : (
            <>
              <p>Sign in with a free account to ask a question.</p>
              <div className="ask-page-signin">
                <Link className="btn" href="/login?next=/ask">Sign in to ask</Link>
                <Link className="btn secondary" href="/signup?next=/ask">Sign up free</Link>
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
