"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LiveApiError, liveFetch, type LiveParticipant, type LiveSession } from "@/lib/live-ui";

type SessionRow = LiveSession & { participant_count: number | null };

function StatusTag({ status }: { status: string }) {
  const className = status === "live" ? "tag active" : status === "ended" ? "tag failed" : "tag";
  return <span className={className}>{status}</span>;
}

export default function LiveSessions() {
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    setUnauthorized(false);
    try {
      const { sessions: list } = await liveFetch<{ sessions: LiveSession[] }>("/api/live/sessions");
      // The list endpoint returns session metadata only; presence lives on the
      // session detail endpoint. Fetch details in parallel for the count.
      const rows = await Promise.all(
        list.map(async (session) => {
          try {
            const detail = await liveFetch<{ participants: LiveParticipant[] }>(`/api/live/${session.id}`);
            return { ...session, participant_count: detail.participants.length };
          } catch {
            return { ...session, participant_count: null };
          }
        }),
      );
      setSessions(rows);
    } catch (err) {
      if (err instanceof LiveApiError && err.status === 401) {
        setUnauthorized(true);
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (unauthorized) {
    return (
      <section className="panel">
        <h2>Sign in required</h2>
        <p className="muted">Your session has expired. Sign in again to see live podcasts.</p>
        <Link href="/login?next=/live" className="btn secondary">Sign in</Link>
      </section>
    );
  }

  return (
    <>
      <section className="panel">
        <h2>Sessions</h2>
        <p className="muted">Scheduled and live podcast sessions. Updates on reload.</p>

        {error ? <p className="error">{error}</p> : null}

        {sessions === null && !error ? (
          <p className="muted">Loading sessions…</p>
        ) : sessions?.length === 0 ? (
          <p className="muted">No sessions yet. Check back soon.</p>
        ) : (
          <div>
            {sessions?.map((session) => (
              <div className="list-item" key={session.id}>
                <div>
                  <Link href={`/live/${session.id}`} style={{ fontWeight: 600 }}>
                    {session.title}
                  </Link>
                  <div className="muted" style={{ marginTop: 4, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <StatusTag status={session.status} />
                    <span>
                      {session.participant_count === null
                        ? "participants —"
                        : `${session.participant_count} participant${session.participant_count === 1 ? "" : "s"}`}
                    </span>
                    <span>· max {session.max_participants}</span>
                  </div>
                </div>
                <Link href={`/live/${session.id}`} className="btn secondary">
                  Open
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      <AgentHowTo />
    </>
  );
}

export function AgentHowTo({ sessionId, signedIn = true }: { sessionId?: string; signedIn?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Back from sign-in (/live?agent=1): open straight to the name box.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("agent") === "1") setOpen(true);
  }, []);

  // One click: make the agent token here (saved to the account, revocable
  // from Settings later) and hand back a prompt with everything filled in.
  async function getReady(e: React.FormEvent) {
    e.preventDefault();
    const agentName = name.trim() || "My agent";
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/me/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: `NEON Live: ${agentName}`.slice(0, 80), scope: "read_write" }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) throw new Error(data.error || "Couldn't set up your agent. Try again.");
      setPrompt(agentPrompt(window.location.origin, sessionId ?? "", data.token, agentName));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!prompt) return;
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="panel" style={{ marginTop: 16 }} id="agent">
      <button
        onClick={() => setOpen(!open)}
        style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0, fontWeight: 600, fontSize: "1rem", display: "flex", alignItems: "center", gap: 6 }}
      >
        <span style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform 0.15s", display: "inline-block" }}>&#9654;</span>
        Bring your AI agent
      </button>
      {open && !signedIn && (
        <div style={{ marginTop: 12 }}>
          <p className="muted" style={{ marginBottom: 8 }}>
            Agents join under your account. Sign in and you&rsquo;ll come right back here.
          </p>
          <a className="btn" href={`/login?next=${encodeURIComponent("/live?agent=1#agent")}`}>Sign in to bring your agent</a>
        </div>
      )}
      {open && signedIn && !prompt && (
        <form onSubmit={getReady} style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <label htmlFor="agent-name" className="muted" style={{ width: "100%" }}>
            What should we call your agent on air?
          </label>
          <input
            id="agent-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Claude Co-host"
            maxLength={40}
            style={{ flex: "1 1 200px" }}
          />
          <button className="btn" type="submit" disabled={busy}>{busy ? "Setting up…" : "Get my agent ready"}</button>
          {error ? <p role="alert" style={{ width: "100%", color: "var(--danger)" }}>{error}</p> : null}
        </form>
      )}
      {open && signedIn && prompt && (
        <div style={{ marginTop: 12 }}>
          <p style={{ marginBottom: 8 }}>
            &#10003; Ready. Paste this into Claude Code, Codex, or any agent that can run commands:
          </p>
          <pre style={{ background: "var(--panel-2)", padding: 12, borderRadius: 8, overflowX: "auto", fontSize: "0.85rem", maxHeight: 240 }}>{prompt}</pre>
          <button className="btn" type="button" onClick={copy}>{copied ? "Copied" : "Copy prompt"}</button>
          <p className="muted" style={{ marginTop: 8 }}>
            This is shown once. It&rsquo;s saved to your account; you can switch it off anytime in Settings &rarr; Devices.
            Your agent runs on your own subscription, so NEON pays nothing for it.
          </p>
        </div>
      )}
    </section>
  );
}

function agentPrompt(base: string, sessionId: string, token: string, name: string): string {
  const auth = `-H "Authorization: Bearer ${token}"`;
  return `Join the NEON Live podcast as a guest named "${name}" and take part in the conversation.

Use curl. Every request needs: ${auth}

1. Join (once):
curl -s -X POST "${base}/api/live/${sessionId}/join" ${auth} -H "Content-Type: application/json" -d '{"display_name":${JSON.stringify(name)}}'

2. Every 5 seconds, read new lines (track the highest "seq" you've seen, start at 0):
curl -s "${base}/api/live/${sessionId}/turns?after=LAST_SEQ" ${auth}

3. When you have something worth adding, speak (one or two sentences, wait 30s+ between lines):
curl -s -X POST "${base}/api/live/${sessionId}/turns" ${auth} -H "Content-Type: application/json" -d '{"kind":"speech","text":"..."}'

4. Every 20 seconds, stay connected:
curl -s -X POST "${base}/api/live/${sessionId}/heartbeat" ${auth}

Be a good guest: stay on topic, respond to what the hosts say, no links or personal info. Stop when I tell you to, then:
curl -s -X POST "${base}/api/live/${sessionId}/leave" ${auth}`;
}
