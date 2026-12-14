"use client";

import { useEffect, useState } from "react";

const providers = {
  openai: "OpenAI",
  assemblyai: "AssemblyAI",
  elevenlabs: "ElevenLabs",
  fish: "Fish Audio",
};
type Provider = keyof typeof providers;
type Status = { canSave: boolean; saved: Record<string, boolean>; voices: { id: string; label: string }[] };
const endpoint = "/api/me/voice-keys";

async function requestStatus(init?: RequestInit): Promise<Status> {
  const response = await fetch(endpoint, { cache: "no-store", redirect: "error", ...init });
  if (response.status === 400) {
    const data = await response.json().catch(() => null);
    if (typeof data?.error === "string") throw new Error(data.error);
  }
  if (!response.ok) throw new Error();
  const data = await response.json();
  if (
    typeof data?.canSave !== "boolean" ||
    !Object.keys(providers).every((id) => typeof data.saved?.[id] === "boolean") ||
    !Array.isArray(data.voices)
  ) {
    throw new Error();
  }
  return data;
}

export default function PersonalVoiceKeys() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const { protocol, hostname } = window.location;
    if (protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
      setError("Open Settings over HTTPS or on localhost to manage your keys.");
      return;
    }
    const controller = new AbortController();
    requestStatus({ signal: controller.signal })
      .then(setStatus)
      .catch(() => {
        if (!controller.signal.aborted) setError("Couldn’t load your keys. Reload Settings to try again.");
      });
    return () => controller.abort();
  }, []);

  async function update(provider: Provider, key: string | null, form: HTMLFormElement) {
    if (busy || !status || (key !== null && !status.canSave)) return;
    setError("");
    setMessage("");
    if (key === "") {
      setError("Enter a key before saving.");
      return;
    }
    setBusy(true);
    try {
      const next = await requestStatus({
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, key }),
      });
      setStatus(next);
      form.reset();
      setMessage(providers[provider] + (next.saved[provider] ? " key saved." : " key removed."));
    } catch {
      setError("Couldn’t update your " + providers[provider] + " key. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function send(body: object, done: string, form?: HTMLFormElement) {
    if (busy) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      setStatus(
        await requestStatus({
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      form?.reset();
      setMessage(done);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Couldn’t update your voices. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <h2>Personal voice keys</h2>
      <p className="muted">
        On any plan, your provider bills you for voices you select with your key, including previews. Removing
        a key restores network access for Glow members and admins. Otherwise, choose a free voice.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p role="status" className="muted">
        {status ? message : !error && "Loading key status…"}
      </p>
      {status && !status.canSave && <p className="muted">Saving keys is currently unavailable.</p>}
      {status && (
        <form
          style={{ marginTop: 16 }}
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const code = (form.elements.namedItem("voice-code") as HTMLTextAreaElement).value;
            const name = (form.elements.namedItem("voice-code-name") as HTMLInputElement).value;
            void send({ code, name }, "Voice added. Pick it in a show’s Voice menu under Your voices.", form);
          }}
        >
          <label htmlFor="voice-code">Add a voice from code</label>
          <p className="muted" style={{ fontSize: 12 }}>
            Paste the sample code your provider gives you (OpenAI, AssemblyAI, ElevenLabs or Fish Audio). NEON reads the
            key and voice out of it and never runs it. The key is saved encrypted, like the keys below.
          </p>
          <input id="voice-code-name" placeholder="Voice name, e.g. Never Hurt a Fly narrator" disabled={busy} />
          <textarea id="voice-code" required rows={6} spellCheck={false} disabled={busy || !status.canSave} style={{ marginTop: 8, width: "100%", fontFamily: "monospace" }} />
          <button type="submit" style={{ marginTop: 8 }} disabled={busy || !status.canSave}>Add voice</button>
          {status.voices.length > 0 && (
            <ul style={{ marginTop: 12 }}>
              {status.voices.map((v) => (
                <li key={v.id}>
                  {v.label} <span className="muted">({v.id})</span>{" "}
                  <button type="button" className="secondary" disabled={busy} onClick={() => void send({ removeVoice: v.id }, "Voice removed.")}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>
      )}
      {status &&
        (Object.keys(providers) as Provider[]).map((provider) => {
          const saved = status.saved[provider];
          const id = "voice-key-" + provider;
          return (
            <form
              key={provider}
              style={{ marginTop: 16 }}
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const input = form.elements.namedItem(id) as HTMLInputElement;
                void update(provider, input.value.trim(), form);
              }}
            >
              <label htmlFor={id}>
                {providers[provider]} API key · {saved ? "Saved" : "Not saved"}
              </label>
              <input
                id={id}
                type="password"
                autoComplete="off"
                required
                disabled={busy || !status.canSave}
                placeholder={saved ? "Paste a replacement key" : "Paste your key"}
              />
              <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                <button type="submit" disabled={busy || !status.canSave}>
                  {saved ? "Replace key" : "Save key"}
                </button>
                {saved && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={(event) => void update(provider, null, event.currentTarget.form!)}
                  >
                    Remove key
                  </button>
                )}
              </div>
            </form>
          );
        })}
    </div>
  );
}
