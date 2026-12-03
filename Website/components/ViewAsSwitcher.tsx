"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ViewAs } from "@/lib/view-as";

const MODES: { value: ViewAs; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "free", label: "User · Free" },
  { value: "subscriber", label: "User · Subscriber" },
];

export default function ViewAsSwitcher({ current }: { current: ViewAs }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isUser = current !== "admin";

  async function choose(viewAs: ViewAs) {
    if (viewAs === current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/me/view-as", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewAs }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Failed (${res.status})`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const btn = (active: boolean): React.CSSProperties => ({
    flex: 1, padding: "8px 12px", borderRadius: 8, cursor: busy ? "wait" : "pointer", fontWeight: 700,
    border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
    background: active ? "var(--accent-soft)" : "transparent", color: "inherit",
  });

  return (
    <section className="settings-section" data-testid="view-as">
      <h3 className="appearance-heading">Test view</h3>
      <p className="muted">Preview the site as each kind of account. Your real admin role is unchanged.</p>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }} role="group" aria-label="View as">
        <button type="button" style={btn(!isUser)} aria-pressed={!isUser} onClick={() => choose("admin")} disabled={busy}>Admin</button>
        <button type="button" style={btn(isUser)} aria-pressed={isUser} onClick={() => choose(isUser ? current : "free")} disabled={busy}>User</button>
      </div>
      {isUser ? (
        <div style={{ display: "flex", gap: 8, marginTop: 8 }} role="group" aria-label="User plan">
          {MODES.slice(1).map((m) => (
            <button key={m.value} type="button" style={btn(current === m.value)} aria-pressed={current === m.value} onClick={() => choose(m.value)} disabled={busy}>
              {m.value === "free" ? "Free user" : "Subscriber"}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <p role="alert" style={{ color: "var(--danger)" }}>{error}</p> : null}
    </section>
  );
}
