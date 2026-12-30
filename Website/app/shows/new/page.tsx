import Link from "next/link";
import ShowWizard from "@/components/ShowWizard";
import QuickShow from "@/components/QuickShow";
import ShowCard from "@/components/ShowCard";
import { auth } from "@/auth";
import { IDEA_START } from "@/lib/show-idea";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = { title: "New show | NEON", alternates: { canonical: "/shows/new" }, robots: { index: false } };

// New show: the four questions, whichever way they came in (jimmy, Dec 30:
// "gone are the 60 questions"). The one-page card (Dec 17) and the wizard still
// work at ?form=card and ?guided=1, but nothing links to them.
// Any signed-in user may make a show (custom shows are the product); the API
// holds non-owners to the free-tier show and generation caps.
export default async function NewShowPage({ searchParams }: { searchParams: Promise<{ guided?: string; form?: string; start?: string }> }) {
  const query = await searchParams;
  const guided = query?.guided === "1";
  const card = query?.form === "card";
  // From the idea box on the home page, which is waiting in this browser.
  const fromIdea = query?.start === "idea";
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
              <Link href={`/login?next=${encodeURIComponent(guided ? "/shows/new?guided=1" : fromIdea ? IDEA_START : "/shows/new")}`} className="btn primary">Sign in</Link>
            </p>
          </div>
        </div>
      </>
    );
  }
  // No extra top bar: the site header and genre carousel sit right above the card.
  return (
    <>
      {guided ? (
        <>
          <p className="muted" style={{ textAlign: "center", margin: "8px 16px 0" }}>
            <Link href="/shows/new?form=card">Rather fill in one card instead?</Link>
          </p>
          <ShowWizard />
        </>
      ) : (
        <div className="container">
          {card ? <ShowCard /> : <QuickShow />}
        </div>
      )}
    </>
  );
}
