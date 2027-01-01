"use client";

import { useState } from "react";
import type { PaidTier } from "@/lib/membership-plans";
import type { PaidPlan } from "@/lib/plans";

// Asks the server for a Stripe page and goes there. With a plan it's the
// checkout; without one it's the page for managing the plan you have.
export default function PlanButton({ plan, manage, className, children }: { plan?: PaidPlan | PaidTier; manage?: { cancel?: boolean; from?: "settings" }; className?: string; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(plan ? "/api/billing/stripe/checkout" : "/api/billing/stripe/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(plan ? { plan } : manage ?? {}),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || "Something went wrong. Try again.");
      window.location.assign(data.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={go} disabled={busy}>{busy ? "Opening…" : children}</button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </>
  );
}
