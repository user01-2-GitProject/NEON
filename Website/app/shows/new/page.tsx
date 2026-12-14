import Link from "next/link";
import { viewingAsOwner } from "@/lib/view-as-server";
import ShowWizard from "@/components/ShowWizard";
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The one-question-per-page new-show wizard. Owners only; members can browse
// and follow, but only owners make shows.
export default async function NewShowPage() {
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
      <ShowWizard />
    </>
  );
}
