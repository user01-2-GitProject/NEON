import Link from "next/link";
import { viewingAsOwner } from "@/lib/view-as-server";
import ShowWizard from "@/components/ShowWizard";
import ShowCard from "@/components/ShowCard";
// The card is a blank show page, so it borrows the show page layout.
import "../[id]/show-detail.css";
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// New show. The simple one-page show card is the default (jimmy, Dec 17);
// the one-question-per-page wizard is optional, at /shows/new?guided=1.
// Owners only; members can browse and follow, but only owners make shows.
export default async function NewShowPage({ searchParams }: { searchParams: Promise<{ guided?: string }> }) {
  const guided = (await searchParams)?.guided === "1";
  const session = await auth();
  const owner = await viewingAsOwner(session);
  if (!owner) {
    // Say why, instead of quietly bouncing them to the home page.
    return (
      <>
        <header className="topbar">
          <h1>
            <span className="brand">NEON</span> Podcasts
          </h1>
          <Link href="/" className="btn secondary">Home</Link>
        </header>
        <div className="wizard">
          <div className="wizard-card">
            <h2>Only NEON's team can make shows right now</h2>
            <p className="muted">
              {session?.user
                ? "You can still listen to and follow every show on NEON."
                : "Sign in to follow shows and join the chat on NEON Live."}
            </p>
            <p style={{ marginTop: 16 }}>
              {session?.user ? (
                <Link href="/" className="btn primary">Browse shows</Link>
              ) : (
                <Link href="/login?next=%2Fshows%2Fnew" className="btn primary">Sign in</Link>
              )}
            </p>
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <header className="topbar">
        <h1>
          <span className="brand">NEON</span> Podcasts
        </h1>
        <Link href="/" className="btn secondary">Cancel</Link>
      </header>
      {guided ? (
        <>
          <p className="muted" style={{ textAlign: "center", margin: "8px 16px 0" }}>
            <Link href="/shows/new">Rather fill in one card instead?</Link>
          </p>
          <ShowWizard />
        </>
      ) : (
        <div className="container">
          <ShowCard />
        </div>
      )}
    </>
  );
}
