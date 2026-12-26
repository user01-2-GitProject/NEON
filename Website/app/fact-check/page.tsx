import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { viewForSession } from "@/lib/view-as-server";
import { crewModels } from "@/lib/council-runner";
import FactCheckBench from "@/components/FactCheckBench";

import "../neon-home.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Fact check test bench · NEON", alternates: { canonical: "/fact-check" }, robots: { index: false } };

export default async function FactCheckBenchPage() {
  const session = await auth();
  if (!session?.user) redirect("/login?next=/fact-check");
  const view = await viewForSession(session);
  if (view.role !== "owner" && view.role !== "staff") redirect("/");
  return (
    <div className="app-shell">
      <header className="settings-header">
        <Link href="/settings" className="settings-back" aria-label="Back">←</Link>
        <h1 className="settings-title">Fact check test bench</h1>
      </header>
      <main className="settings-body">
        <FactCheckBench models={crewModels()} />
      </main>
    </div>
  );
}
