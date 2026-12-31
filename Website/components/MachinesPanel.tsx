"use client";

import { useEffect, useState } from "react";
import type { MachineRow } from "@/lib/machine-jobs";

type View = { machines: MachineRow[]; shows: string[] };

// Asks every 15 seconds, so a few minutes of silence means it is off (lib/machine-jobs.ts).
const awake = (m: MachineRow) => m.working || (m.last_seen_at !== null && Date.now() - Date.parse(m.last_seen_at) < 3 * 60_000);
const state = (m: MachineRow) =>
  !m.enabled ? "Switched off" : m.working ? "Reading now" : awake(m) ? "On, waiting for work" : m.last_seen_at ? `Not seen since ${new Date(m.last_seen_at).toLocaleString()}` : "Not connected yet";
const helps = (seconds: number) => (seconds === 0 ? "goes first" : `helps after ${seconds} seconds`);

// Owner-only: NEON's own computers that read episodes aloud.
export default function MachinesPanel() {
  const [view, setView] = useState<View | null>(null);
  const [name, setName] = useState("");
  const [after, setAfter] = useState("0");
  const [newKey, setNewKey] = useState<{ name: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask<T>(url: string, init?: RequestInit): Promise<T> {
    const res = await fetch(url, init);
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(data.error || "That didn't work. Try again.");
    return data;
  }
  const load = async () => setView(await ask<View>("/api/machines"));
  async function change(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, []);

  const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const add = () => change(async () => {
    const { key } = await ask<{ key: string }>("/api/machines", json("POST", { name: name.trim(), helps_after: Number(after) }));
    setNewKey({ name: name.trim(), key });
    setName("");
    setAfter("0");
  });

  return (
    <section className="panel" aria-labelledby="machines-title">
      <h2 id="machines-title">NEON&apos;s own machines</h2>
      <p className="muted">
        Computers of ours that read episodes aloud. Each one asks the website for work, so nothing on it is opened to the
        internet. When none of them answers, a Microsoft voice reads the episode.
      </p>
      {view?.machines.length ? (
        <ul style={{ listStyle: "none", padding: 0 }}>
          {view.machines.map((m) => (
            <li key={m.id} className="list-item" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "10px 0" }}>
              <div>
                <strong>{m.name}</strong>
                <p className="muted" style={{ margin: 0 }}>{state(m)} · {helps(m.helps_after)}</p>
              </div>
              <button type="button" className="btn secondary" disabled={busy} onClick={() => change(async () => { await ask(`/api/machines/${m.id}`, json("PATCH", { enabled: !m.enabled })); })}>
                {m.enabled ? "Switch off" : "Switch on"}
              </button>
            </li>
          ))}
        </ul>
      ) : view ? <p>No machines yet.</p> : null}
      {view ? (
        <p className="muted">
          {view.shows.includes("all") ? "They read every show with one of their voices." : view.shows.length ? `They read ${view.shows.length === 1 ? "1 show" : `${view.shows.length} shows`}.` : "They don't read any show yet."}
        </p>
      ) : null}
      {newKey ? (
        <div role="status">
          <p><strong>{newKey.name}&apos;s key.</strong> Copy it to the machine now. It won&apos;t be shown again.</p>
          <input readOnly aria-label={`Key for ${newKey.name}`} value={newKey.key} onFocus={(e) => e.target.select()} />
          <button type="button" className="btn secondary" style={{ marginTop: 8 }} onClick={() => setNewKey(null)}>I&apos;ve copied it</button>
        </div>
      ) : null}
      <label htmlFor="machine-name">Add a machine</label>
      <input id="machine-name" value={name} maxLength={40} placeholder="The bat" onChange={(e) => setName(e.target.value)} />
      <label htmlFor="machine-after">When it helps</label>
      <select id="machine-after" value={after} onChange={(e) => setAfter(e.target.value)}>
        <option value="0">Goes first</option>
        <option value="60">Only what has waited a minute</option>
        <option value="180">Only what has waited 3 minutes</option>
      </select>
      <button type="button" className="btn" style={{ marginTop: 8 }} disabled={busy || !name.trim()} onClick={add}>Add it</button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </section>
  );
}
