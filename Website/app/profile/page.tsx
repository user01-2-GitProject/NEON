import Link from "next/link";
import { redirect } from "next/navigation";
import SignOutButton from "@/components/SignOutButton";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { planOf } from "@/lib/limits";
import { PLAN_NAMES } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = { title: "Profile | NEON", alternates: { canonical: "/profile" }, robots: { index: false } };

// Profile: the page behind the profile circle.
export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user) redirect("/login?next=/profile");
  const name = session.user.name ?? session.user.email ?? "NEON Listener";

  const plan = session.user.id ? await planOf(sql, session.user.id) : "free";

  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "24px 16px", display: "grid", gap: 16, justifyItems: "center" }}>
      <div className="site-circle site-circle-profile" style={{ width: 96, height: 96, fontSize: 36 }} aria-hidden="true">N</div>
      <h1 style={{ margin: 0, fontSize: 20 }}>{name}</h1>
      <p className="muted" style={{ margin: 0 }}>{PLAN_NAMES[plan]} plan · <Link href="/plans">{plan === "free" ? "Get more shows" : "Manage"}</Link></p>
      <div style={{ display: "flex", gap: 12 }}>
        <Link href="/settings" className="secondary" style={{ padding: "8px 14px", border: "1px solid var(--hairline)", borderRadius: 8 }}>⚙ Settings</Link>
        <SignOutButton />
      </div>
    </main>
  );
}
