"use client";

import { signOut } from "next-auth/react";
import { useState } from "react";
import CodeField from "@/components/CodeField";
import { CONTACT_EMAIL, SHOWS_STAY } from "@/lib/contact";
import { sendJson, wordsOf } from "@/lib/send-json";

export default function DeleteAccountPanel({ email }: { email: string }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(step: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await step();
    } catch (err) {
      setError(wordsOf(err));
    } finally {
      setBusy(false);
    }
  }
  const sendCode = () => run(async () => {
    await sendJson("/api/me/confirm", "POST", { purpose: "delete" });
    setSent(true);
  });
  const deleteAccount = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await sendJson("/api/me", "DELETE", { code });
      await signOut({ callbackUrl: "/login" });
    });
  };

  return (
    <section className="panel" id="delete">
      <h3>Delete account</h3>
      <p className="muted">Permanently delete your account, keys and follows. This cannot be undone. A plan bought on the website is cancelled at once; cancel one bought in the Android app in Google Play first. <strong>{SHOWS_STAY}</strong> You won&apos;t be able to change or remove them. If you don&apos;t want a cloned voice to stay, remove it from its show first.</p>
      {!sent ? (
        <>
          <p className="muted">To make sure it&apos;s you, we&apos;ll send a code to {email}.</p>
          <button type="button" className="secondary" disabled={busy} onClick={sendCode}>{busy ? "Sending…" : "Delete account"}</button>
        </>
      ) : (
        <form onSubmit={deleteAccount}>
          <CodeField id="delete-code" label={`Code sent to ${email}`} value={code} onChange={setCode} />
          <div className="settings-actions">
            <button type="submit" className="danger" disabled={busy || code.length !== 6}>{busy ? "Deleting…" : "Delete my account for good"}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => { setSent(false); setCode(""); setError(null); }}>Keep my account</button>
          </div>
        </form>
      )}
      {error ? <p className="error" role="alert">{error} <span className="muted">Stuck? Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</span></p> : null}
    </section>
  );
}
