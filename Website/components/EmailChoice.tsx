"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CONSENT_TEXT, type EmailChoice as Choice, type EmailSource } from "@/lib/email-list";

async function post(url: string, body: object): Promise<string | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return data.error || "That didn't save. Try again in a minute.";
  } catch {
    return "That didn't save. Check your connection and try again.";
  }
}

/** The on/off switch for someone signed in: one button, saved on the click. */
export function EmailSwitch({ email, choice, source }: { email: string; choice: Choice | null; source: EmailSource }) {
  const [now, setNow] = useState(choice);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = now === "on";

  async function flip() {
    setBusy(true);
    const failed = await post("/api/email-list", { on: !on, source });
    setError(failed);
    if (!failed) setNow(on ? "off" : "on");
    setBusy(false);
  }

  return (
    <>
      <p role="status">{on ? <><strong>{email}</strong> is on the list.</> : <><strong>{email}</strong> is not on the list. We won&apos;t email you about it.</>}</p>
      <button type="button" className={on ? undefined : "secondary"} disabled={busy} onClick={flip}>
        {on ? "Take me off" : "Email me about the next big project"}
      </button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </>
  );
}

/** For anyone signed out: type an address to take it off. */
export function EmailRemoveForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (done) return <p role="status">Done. If that address was on the list, it&apos;s off now.</p>;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const failed = await post("/api/email-list", { email });
        setError(failed);
        setDone(!failed);
        setBusy(false);
      }}
    >
      <label htmlFor="remove-email">Take an address off the list</label>
      <input id="remove-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <button type="submit" disabled={busy} style={{ marginTop: 10 }}>Take me off</button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </form>
  );
}

/**
 * Where the link in an email lands: opening it takes them off, with nothing
 * else to press. The page does it with a POST instead of on the page load
 * itself, because mail scanners open every link and would opt people out.
 */
export function EmailLinkOptOut({ token }: { token: string }) {
  const [state, setState] = useState<"working" | "off" | "on" | "failed">("working");
  const [error, setError] = useState("");
  const url = `/api/email-list?t=${encodeURIComponent(token)}`;
  const started = useRef(false);

  async function set(on: boolean) {
    const failed = await post(url, { on });
    setError(failed ?? "");
    setState(failed ? "failed" : on ? "on" : "off");
  }
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Keep their private link out of history and the site's measurement tools.
    window.history.replaceState(null, "", window.location.pathname);
    void set(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "failed") {
    return (
      <>
        <p className="error" role="alert">{error}</p>
        <button type="button" onClick={() => void set(false)}>Try again</button>
        <div style={{ marginTop: 20 }}><EmailRemoveForm /></div>
      </>
    );
  }
  return (
    <>
      <p role="status">
        {state === "working" ? "Taking you off the list…" : state === "off" ? <strong>You&apos;re off the list. We won&apos;t email you about it again.</strong> : "You're back on the list."}
      </p>
      {state === "off" ? <button type="button" className="secondary" onClick={() => void set(true)}>That was a mistake, put me back</button> : null}
      {state === "on" ? <button type="button" onClick={() => void set(false)}>Take me off</button> : null}
    </>
  );
}

/** Asks members who have never answered, once. Either button makes it go away for good. */
export function EmailAskCard() {
  const [answer, setAnswer] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function say(on: boolean) {
    setBusy(true);
    const failed = await post("/api/email-list", { on, source: "home" });
    setError(failed);
    if (!failed) setAnswer(on ? "on" : "off");
    setBusy(false);
  }

  return (
    <section className="panel email-ask" aria-label="Emails about our next project">
      {answer ? (
        <p role="status">
          {answer === "on" ? "You're on the list." : "No problem, we won't email you about it."} Change this anytime in <Link href="/email-choices">Email choices</Link>.
        </p>
      ) : (
        <>
          <h2>Want to hear about our next big project?</h2>
          <p>{CONSENT_TEXT} You can leave with one click. We also updated our <Link href="/privacy">Privacy Policy</Link> and <Link href="/terms">Terms</Link>, including what happens to your shows if you delete your account.</p>
          <div className="email-ask-buttons">
            <button type="button" disabled={busy} onClick={() => void say(true)}>Yes, email me</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void say(false)}>No thanks</button>
          </div>
          {error ? <p className="error" role="alert">{error}</p> : null}
        </>
      )}
    </section>
  );
}
