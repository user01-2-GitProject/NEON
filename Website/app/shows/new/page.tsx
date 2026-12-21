import Link from "next/link";
import ShowWizard from "@/components/ShowWizard";
import ShowCard from "@/components/ShowCard";
// The card is a blank show page, so it borrows the show page layout.
import "../[id]/show-detail.css";
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// New show. The simple one-page show card is the default (jimmy, Dec 17);
// the one-question-per-page wizard is optional, at /shows/new?guided=1.
// Any signed-in user may make a show (custom shows are the product); the API
// holds non-owners to the free-tier show and generation caps.
export default async function NewShowPage({ searchParams }: { searchParams: Promise<{ guided?: string }> }) {
  const guided = (await searchParams)?.guided === "1";
  const session = await auth();
  if (!session?.user) {
    // The middleware normally sends guests to sign in first; this is the fallback.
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
            <h2>Make your own show</h2>
            <p className="muted">Sign in and NEON builds a show around what you want to hear.</p>
            <p style={{ marginTop: 16 }}>
              <Link href={`/login?next=${encodeURIComponent(guided ? "/shows/new?guided=1" : "/shows/new")}`} className="btn primary">Sign in</Link>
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
