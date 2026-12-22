"use client";

import { useState } from "react";

// The OpenRouter "key track" switch. The site runs on the main key; the
// backup key sits locked until the owner swaps tracks here by hand. Nothing
// swaps automatically (lib/openrouter-key.ts).

export type KeyTrackView = {
  openrouter_key_set: boolean;
  openrouter_key_source: "settings" | "env" | "none";
  openrouter_key_hint: string | null;
  openrouter_key_slot: "primary" | "backup";
  openrouter_key_slot_changed_at: string | null;
  openrouter_backup_key_set: boolean;
  openrouter_backup_key_source: "settings" | "env" | "none";
  openrouter_backup_key_hint: string | null;
};

const sourceLabel = (source: "settings" | "env" | "none", hint: string | null) =>
  source === "settings" ? `Saved here (${hint ?? "••••"})` : source === "env" ? "Server secret" : "Not set";

export default function OpenRouterKeyTrack<T extends KeyTrackView>({
  view,
  onChange,
}: {
  view: T;
  onChange: (next: T) => void;
}) {
  const [backupKey, setBackupKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const onBackup = view.openrouter_key_slot === "backup";
  const target = onBackup ? "primary" : "backup";
  const canSwap = target === "backup" ? view.openrouter_backup_key_set : view.openrouter_key_set;

  async function post(payload: Record<string, unknown>, done: string) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { error?: string }).error || "That didn't save.");
      onChange(data as T);
      setBackupKey("");
      setNote(done);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function swap() {
    const question =
      target === "backup"
        ? "Swap every OpenRouter call to the BACKUP key? The main key stops being used until you swap back."
        : "Swap every OpenRouter call back to the MAIN key? The backup goes back to locked.";
    if (!window.confirm(question)) return;
    post(
      { openrouter_key_slot: target, confirm_swap: true },
      target === "backup" ? "Swapped. The site is on the backup key now." : "Swapped back. The site is on the main key.",
    );
  }

  return (
    <section className="panel" aria-labelledby="key-track-title" style={{ marginTop: 16 }}>
      <h3 id="key-track-title" style={{ marginTop: 0 }}>OpenRouter key track</h3>
      <p data-testid="key-track-active" style={{ fontWeight: 600 }}>
        Running on: {onBackup ? "Backup key" : "Main key"}
        {view.openrouter_key_slot_changed_at ? (
          <span className="muted" style={{ fontWeight: 400 }}>
            {" "}· swapped {new Date(view.openrouter_key_slot_changed_at).toLocaleString()}
          </span>
        ) : null}
      </p>
      <p className="muted" style={{ fontSize: 13 }}>
        The backup key is locked. The site never switches to it on its own, even when the main key
        runs out. Only the swap button below moves every show, fact-check and LIVE call over, and
        the same button moves them back.
      </p>
      <ul className="muted" style={{ fontSize: 13, paddingLeft: 18 }}>
        <li>Main key: {sourceLabel(view.openrouter_key_source, view.openrouter_key_hint)}</li>
        <li>Backup key: {sourceLabel(view.openrouter_backup_key_source, view.openrouter_backup_key_hint)}</li>
      </ul>

      <label htmlFor="backupKey">Backup OpenRouter key</label>
      <input
        id="backupKey"
        type="password"
        autoComplete="off"
        value={backupKey}
        onChange={(e) => setBackupKey(e.target.value)}
        placeholder={view.openrouter_backup_key_set ? "Saved. Paste a new key to replace it" : "sk-or-..."}
      />
      <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn secondary"
          disabled={busy || backupKey.trim() === ""}
          onClick={() =>
            post(
              { openrouter_api_key_backup: backupKey.trim() },
              onBackup ? "Backup key saved. The site is on the backup track, so it's in use now." : "Backup key saved. It stays locked.",
            )
          }
        >
          Save backup key
        </button>
        {view.openrouter_backup_key_source === "settings" ? (
          <button
            type="button"
            className="btn secondary"
            disabled={busy}
            onClick={() => post({ clear_openrouter_api_key_backup: true }, "Saved backup key cleared.")}
          >
            Clear saved backup key
          </button>
        ) : null}
      </div>

      <div style={{ marginTop: 14 }}>
        <button type="button" onClick={swap} disabled={busy || !canSwap} data-testid="key-track-swap">
          {target === "backup" ? "Swap to backup key" : "Swap back to main key"}
        </button>
        {!canSwap ? (
          <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            {target === "backup" ? "Add a backup key first." : "Add a main key first."}
          </p>
        ) : null}
      </div>

      {error ? <p className="error">{error}</p> : null}
      {note ? <p className="muted" style={{ marginTop: 8 }}>{note}</p> : null}
    </section>
  );
}
