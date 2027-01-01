"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import CodeField from "@/components/CodeField";
import { sendJson, wordsOf } from "@/lib/send-json";

/** Change email (a code from the old address and one from the new), and where the password lives. */
export default function EmailPasswordPanel({ email }: { email: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [newCode, setNewCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (!sent) {
        await sendJson("/api/me/confirm", "POST", { purpose: "email", email: next });
        setSent(true);
      } else {
        await sendJson("/api/me/email", "PUT", { email: next, code, new_code: newCode });
        close();
        setDone(true);
        router.refresh();
      }
    } catch (err) {
      setError(wordsOf(err));
    } finally {
      setBusy(false);
    }
  }
  function close() {
    setOpen(false);
    setSent(false);
    setNext("");
    setCode("");
    setNewCode("");
    setError(null);
  }

  return (
    <section className="panel">
      <h3>Email</h3>
      <p>{email}</p>
      {done ? <p role="status">Your email is changed. Keep signing in with the same Google account as before.</p> : null}
      {!open ? (
        <button type="button" className="secondary" onClick={() => { setOpen(true); setDone(false); }}>Change email</button>
      ) : (
        <form onSubmit={submit}>
          <label htmlFor="new-email">New email</label>
          <input id="new-email" type="email" autoComplete="email" value={next} onChange={(e) => setNext(e.target.value)} disabled={sent} required />
          {sent ? (
            <>
              <p className="muted" role="status">We sent a code to each address. They work for 10 minutes.</p>
              <CodeField id="old-email-code" label={`Code sent to ${email}`} value={code} onChange={setCode} />
              <CodeField id="new-email-code" label={`Code sent to ${next}`} value={newCode} onChange={setNewCode} />
            </>
          ) : (
            <p className="muted">To make sure it&apos;s you, we&apos;ll send one code to {email} and one to the new address.</p>
          )}
          {error ? <p className="error" role="alert">{error}</p> : null}
          <div className="settings-actions">
            <button type="submit" disabled={busy}>{busy ? "One moment…" : sent ? "Change my email" : "Send the codes"}</button>
            <button type="button" className="secondary" disabled={busy} onClick={close}>Cancel</button>
          </div>
        </form>
      )}

      <h3 className="settings-split">Password</h3>
      <p className="muted">You sign in to NEON with Google, so your password is your Google one. NEON never sees or keeps it.</p>
      <a className="btn secondary" href="https://myaccount.google.com/signinoptions/password" target="_blank" rel="noopener noreferrer">Change password at Google</a>
    </section>
  );
}
