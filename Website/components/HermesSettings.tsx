"use client";

import { useEffect, useState } from "react";

type Job = { id: string; label: string; on: boolean; model: string };
type View = {
  base_url: string;
  key_set: boolean;
  key_hint: string | null;
  access_id: string;
  access_secret_set: boolean;
  model: string;
  timeout_s: number;
  jobs: Job[];
  can_save: boolean;
  url_ok: boolean;
};

// Settings → Hermes. Lets the owner send any AI text job to their own Hermes
// agent (free or local models) instead of OpenRouter. OpenRouter stays the
// backup, so a sleeping Rig never stops an episode.
export default function HermesSettings() {
  const [view, setView] = useState<View | null>(null);
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [accessId, setAccessId] = useState("");
  const [accessSecret, setAccessSecret] = useState("");
  const [model, setModel] = useState("");
  const [timeoutS, setTimeoutS] = useState(120);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function fill(v: View) {
    setView(v);
    setBaseUrl(v.base_url);
    setAccessId(v.access_id);
    setModel(v.model);
    setTimeoutS(v.timeout_s);
    setJobs(v.jobs);
    setApiKey("");
    setAccessSecret("");
  }

  useEffect(() => {
    fetch("/api/settings/hermes")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Couldn't load Hermes settings.");
        fill(d as View);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  async function put(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const r = await fetch("/api/settings/hermes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Couldn't save.");
      fill(d as View);
      setNote("✅ Saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      base_url: baseUrl,
      access_id: accessId,
      model,
      timeout_s: timeoutS,
      jobs: jobs.map((j) => ({ id: j.id, on: j.on, model: j.model })),
    };
    if (apiKey.trim()) payload.api_key = apiKey.trim();
    if (accessSecret.trim()) payload.access_secret = accessSecret.trim();
    put(payload);
  }

  async function test() {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const r = await fetch("/api/settings/hermes", { method: "POST" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Couldn't run the test.");
      if (d.ok) setNote(`✅ ${d.message}`);
      else setError(d.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const setJob = (id: string, patch: Partial<Job>) =>
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)));

  return (
    <div className="panel">
      <h2>Hermes (free and local models)</h2>
      <p className="muted">
        Send any AI job to your own Hermes agent instead of OpenRouter. If Hermes doesn&apos;t
        answer, the job uses OpenRouter like before, so nothing stops working when the Rig is off.
        Covers and web look-ups always use OpenRouter.
      </p>

      {view === null && !error ? <p className="muted">Loading…</p> : null}
      {view && !view.can_save ? (
        <p className="error">Keys can&apos;t be saved yet: the server&apos;s LIVE_KEY_SECRET isn&apos;t set.</p>
      ) : null}

      <form onSubmit={save}>
        <label htmlFor="hermes-url">Hermes address</label>
        <input
          id="hermes-url"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="https://hermes.yourdomain.com"
          autoComplete="off"
        />

        <label htmlFor="hermes-key" style={{ marginTop: 12 }}>Hermes key (API_SERVER_KEY)</label>
        <input
          id="hermes-key"
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={view?.key_set ? `Saved: ${view.key_hint ?? "••••"}. Paste a new one to replace` : "Paste the key"}
        />

        <label htmlFor="hermes-access-id" style={{ marginTop: 12 }}>Cloudflare Access ID (optional)</label>
        <input
          id="hermes-access-id"
          value={accessId}
          onChange={(e) => setAccessId(e.target.value)}
          placeholder="….access"
          autoComplete="off"
        />
        <label htmlFor="hermes-access-secret" style={{ marginTop: 12 }}>Cloudflare Access secret (optional)</label>
        <input
          id="hermes-access-secret"
          type="password"
          autoComplete="off"
          value={accessSecret}
          onChange={(e) => setAccessSecret(e.target.value)}
          placeholder={view?.access_secret_set ? "Saved. Paste a new one to replace" : "Paste the secret"}
        />

        <label htmlFor="hermes-model" style={{ marginTop: 12 }}>Model name to ask Hermes for (optional)</label>
        <input
          id="hermes-model"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="Blank = Hermes uses its own model"
          autoComplete="off"
        />

        <label htmlFor="hermes-timeout" style={{ marginTop: 12 }}>Wait this long before using OpenRouter (seconds)</label>
        <input
          id="hermes-timeout"
          type="number"
          min={5}
          max={600}
          value={timeoutS}
          onChange={(e) => setTimeoutS(Number(e.target.value))}
        />

        <fieldset style={{ marginTop: 16, border: 0, padding: 0 }}>
          <legend style={{ fontWeight: 600 }}>Which jobs go to Hermes</legend>
          {jobs.map((j) => (
            <div key={j.id} style={{ marginTop: 10 }}>
              <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={j.on} onChange={(e) => setJob(j.id, { on: e.target.checked })} />
                {j.label}
              </label>
              {j.on ? (
                <input
                  aria-label={`Model for ${j.label}`}
                  value={j.model}
                  onChange={(e) => setJob(j.id, { model: e.target.value })}
                  placeholder="Model for this job (blank = the one above)"
                  style={{ marginTop: 4 }}
                  autoComplete="off"
                />
              ) : null}
            </div>
          ))}
        </fieldset>

        {error ? <p className="error">{error}</p> : null}
        {note ? <p className="muted" style={{ marginTop: 8 }}>{note}</p> : null}

        <div style={{ marginTop: 14, display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="submit" disabled={busy}>{busy ? "Working…" : "Save Hermes settings"}</button>
          <button type="button" className="btn secondary" onClick={test} disabled={busy || !view?.key_set}>
            Test Hermes
          </button>
          {view?.key_set ? (
            <button type="button" className="btn secondary" disabled={busy} onClick={() => put({ clear_api_key: true, clear_access_secret: true })}>
              Remove saved keys
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
