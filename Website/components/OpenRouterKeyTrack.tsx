"use client";

import { useState } from "react";
import type { KeyCheck, KeysCheck } from "@/lib/openrouter-check";

// The OpenRouter "key track" switch. The site runs on the main key and moves to
// the backup by itself when the main key runs out of credit
// (lib/openrouter-backup.ts). The button here moves it by hand, either way.

export type KeyTrackView = {
  openrouter_key_set: boolean;
  openrouter_key_source: "settings" | "env" | "none";
  openrouter_key_hint: string | null;
  openrouter_key_slot: "primary" | "backup";
  openrouter_key_slot_changed_at: string | null;
  openrouter_key_slot_changed_by: "auto" | "owner";
  openrouter_out_of_credit_at: string | null;
  openrouter_backup_key_set: boolean;
  openrouter_backup_key_source: "settings" | "env" | "none";
  openrouter_backup_key_hint: string | null;
};

const sourceLabel = (source: "settings" | "env" | "none", hint: string | null) =>
  source === "settings" ? `Saved here (${hint ?? "••••"})` : source === "env" ? "Server secret" : "Not set";

const time = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function checkWords(check: KeyCheck): string {
  if (check.state === "none") return "not set";
  if (check.state === "refused") return "OpenRouter doesn't accept it";
  if (check.state === "no_answer") return "OpenRouter didn't answer, so try again in a minute";
  return [
    "OpenRouter accepts it",
    check.spent_today !== null ? `spent $${check.spent_today.toFixed(2)} today` : "",
    check.limit_left !== null ? `$${check.limit_left.toFixed(2)} left under its own limit` : "",
    check.never_paid ? "its account has never bought credit" : "",
  ].filter(Boolean).join(", ");
}

function accountWords(check: KeysCheck): string {
  if (check.same_account === true) return "Both keys are on the same OpenRouter account, so they share one balance. The backup won't help when that runs out.";
  if (check.same_account === false) return "The keys are on different OpenRouter accounts, so the backup has its own balance.";
  return "I couldn't tell whether they share an account.";
}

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
  const [check, setCheck] = useState<KeysCheck | null>(null);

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

  async function checkBoth() {
    setBusy(true);
    setError(null);
    setNote(null);
    setCheck(null);
    try {
      const res = await fetch("/api/settings/openrouter-check", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { error?: string }).error || "That check didn't work.");
      setCheck(data as KeysCheck);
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
        : "Swap every OpenRouter call back to the MAIN key? Add credit to it first, or the website moves to the backup again.";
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
            {" "}· {onBackup && view.openrouter_key_slot_changed_by === "auto"
              ? `the main key ran out on ${time(view.openrouter_key_slot_changed_at)}, so the website moved by itself`
              : `swapped ${time(view.openrouter_key_slot_changed_at)}`}
          </span>
        ) : null}
      </p>
      <p className="muted" style={{ fontSize: 13 }}>
        When the main key runs out of credit, the website moves to the backup key by itself and
        emails the owners. It never moves back by itself: add credit to the main key, then use the
        swap button below. The button also works any time. LIVE moves too, unless it has a key of
        its own.
      </p>
      {view.openrouter_out_of_credit_at ? (
        <p className="error" role="alert">
          {onBackup
            ? `The backup key was out of credit on ${time(view.openrouter_out_of_credit_at)}.`
            : view.openrouter_backup_key_set
            ? `Both keys were out of credit on ${time(view.openrouter_out_of_credit_at)}.`
            : `The main key was out of credit on ${time(view.openrouter_out_of_credit_at)}, and no backup key is saved.`}{" "}
          {onBackup
            ? "Add credit to the backup and it carries on by itself, or add it to the main key and swap back."
            : "Add credit to a key and it carries on by itself."}
        </p>
      ) : null}
      {!view.openrouter_backup_key_set && !view.openrouter_out_of_credit_at ? (
        <p className="error">No backup key is saved, so there is nothing to move to when the main key runs out.</p>
      ) : null}
      <ul className="muted" style={{ fontSize: 13, paddingLeft: 18 }}>
        <li>Main key: {sourceLabel(view.openrouter_key_source, view.openrouter_key_hint)}</li>
        <li>Backup key: {sourceLabel(view.openrouter_backup_key_source, view.openrouter_backup_key_hint)}</li>
      </ul>
      <button type="button" className="btn secondary" onClick={checkBoth} disabled={busy} data-testid="key-track-check">
        Check both keys
      </button>
      {check ? (
        <div role="status" className="muted" style={{ fontSize: 13, margin: "8px 0" }}>
          <p style={{ margin: 0 }}>Main key: {checkWords(check.main)}.</p>
          <p style={{ margin: 0 }}>Backup key: {checkWords(check.backup)}.</p>
          <p style={{ margin: 0 }}>{accountWords(check)}</p>
          <p style={{ margin: 0 }}>
            This check can&apos;t see how much credit is left. That&apos;s at{" "}
            <a href="https://openrouter.ai/settings/credits" target="_blank" rel="noreferrer">openrouter.ai/settings/credits</a>, signed in to each key&apos;s account.
          </p>
        </div>
      ) : null}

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
              onBackup ? "Backup key saved. The site is on the backup track, so it's in use now." : "Backup key saved. The website moves to it if the main key runs out.",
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
