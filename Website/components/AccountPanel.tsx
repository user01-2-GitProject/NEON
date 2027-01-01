"use client";

import { signOut } from "next-auth/react";
import { useState } from "react";
import { CONTACT_EMAIL } from "@/lib/contact";
import { sendJson, wordsOf } from "@/lib/send-json";

/** Your data, logging out everywhere, and support. */
export default function AccountPanel({ version }: { version: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function logOutEverywhere() {
    if (!window.confirm("Log out of NEON on every browser and phone, including this one?")) return;
    setBusy(true);
    setError(null);
    try {
      await sendJson("/api/me/sessions", "DELETE");
      await signOut({ callbackUrl: "/login" });
    } catch (e) {
      setError(wordsOf(e));
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h3>Your data</h3>
      <p className="muted">One file with your profile, follows, shows, scripts, posts and plan history.</p>
      <a className="btn secondary" href="/api/me/export" download>Download my data</a>

      <h3 className="settings-split">Log out everywhere</h3>
      <p className="muted">Every browser and phone, this one too. Keys you made for agents keep working; switch those off below.</p>
      <button type="button" className="secondary" disabled={busy} onClick={logOutEverywhere}>{busy ? "Logging out…" : "Log out of every device"}</button>
      {error ? <p className="error" role="alert">{error}</p> : null}

      <h3 className="settings-split">Support</h3>
      <p className="muted">Write to us at {CONTACT_EMAIL}.</p>
      <a className="btn secondary" href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Help with NEON (version ${version})`)}`}>Contact support</a>
    </section>
  );
}
