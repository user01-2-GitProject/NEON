"use client";

import { useEffect, useState } from "react";

type FishKeyView = {
  byok_required: boolean;
  key_set: boolean;
  key_hint: string | null;
  get_key_url: string;
};

// Your own Fish Audio key. This panel only appears when the owner has
// turned on bring-your-own-key mode for Fish voices (Settings → Voice);
// in normal mode the site's key covers everyone and there is nothing here.
export default function FishKeyPanel() {
  const [view, setView] = useState<FishKeyView | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function send(init?: RequestInit) {
    const res = await fetch("/api/me/fish", init);
    const data = (await res.json().catch(() => ({}))) as FishKeyView & { error?: string };
    if (!res.ok) throw new Error(data.error || "Request failed");
    setView(data);
  }

  useEffect(() => {
    send().catch(() => setView(null));
  }, []);

  if (!view?.byok_required) return null;

  async function post(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await send({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setApiKey("");
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {};
    payload.fish_api_key = apiKey.trim();
    if (apiKey.trim()) void post(payload);
  }

  function clearKey() {
    const payload: Record<string, unknown> = {};
    payload.clear_fish_api_key = true;
    void post(payload);
  }

  return (
    <div className="panel">
      <h2>Your Fish Audio key</h2>
      <p className="muted">
        Fish Audio voices are set to bring-your-own-key: they speak with <strong>your</strong> Fish Audio account,
        not the site&rsquo;s. Paste your key once and Fish voices work for your shows.{" "}
        <a href={view.get_key_url} target="_blank" rel="noreferrer">
          Get a free Fish Audio API key
        </a>
      </p>
      <form onSubmit={save}>
        <label htmlFor="fish-own-key">Fish Audio API key</label>
        <input
          id="fish-own-key"
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={view.key_set ? `Saved: ${view.key_hint ?? "••••"} — paste a new key to replace` : "Paste your Fish Audio key"}
        />
        {error ? <p className="error">{error}</p> : null}
        {saved ? <p className="muted" style={{ marginTop: 8 }}>✅ Saved</p> : null}
        <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
          <button type="submit" disabled={busy || !apiKey.trim()}>
            {busy ? "Saving…" : "Save key"}
          </button>
          {view.key_set ? (
            <button type="button" className="secondary" disabled={busy} onClick={clearKey}>
              Clear saved key
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
