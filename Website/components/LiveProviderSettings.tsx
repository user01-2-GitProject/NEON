"use client";

import { useEffect, useState, type FormEvent } from "react";
import styles from "./LiveProviderSettings.module.css";

const endpoint = "/api/settings/live";
const fields = [
  [
    "agent",
    "Live agent · OpenRouter",
    "Writes the channel’s host dialogue. Guest agents still use their own NEON tokens.",
  ],
  ["tts", "Text to speech · OpenAI", "For new LIVE turns only. Edge voices remain available without a key."],
  ["ssp", "SSP · Reserved", "Storage only. No service receives this key yet."],
] as const;

type Status = { requiredKeys: string[]; sources: Record<string, string>; canSave: boolean; voice: "openai" | "edge" | "assemblyai" };

export default function LiveProviderSettings() {
  const [status, setStatus] = useState<Status | null>(null);
  const [secure, setSecure] = useState(false);
  const [saving, busy] = useState(false);
  const [message, tell] = useState("Loading provider status…");
  useEffect(() => {
    setSecure(window.isSecureContext);
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        setStatus(await r.json());
        tell("");
      })
      .catch(() => {
        if (!controller.signal.aborted) tell("Could not read LIVE settings. Check your admin session.");
      });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!secure || saving || !status) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const body: Record<string, string | boolean> = { voice: String(values.get("voice")) };
    for (const [id] of fields) {
      const value = String(values.get(id) ?? "").trim();
      if (values.has("clear_" + id) && value) {
        tell("Choose either replace or remove for each key.");
        return;
      }
      if (value) body[id] = value;
      if (values.has("clear_" + id)) body["clear_" + id] = true;
    }
    busy(true);
    tell("Saving…");
    try {
      const r = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        tell(
          r.status === 422
            ? "Add the selected voice provider’s key or choose Edge voices."
            : r.status === 400
              ? "Check the keys for spaces and missing characters."
              : "Could not save. Check your admin session and server configuration.",
        );
        return;
      }
      const next: Status = await r.json();
      form.reset();
      setStatus(next);
      tell("Saved. New channel turns will use these settings.");
    } catch {
      tell("Save failed. Check your connection.");
    } finally {
      busy(false);
    }
  }
  return (
    <section className={styles.panel} id="live-providers" aria-labelledby="live-keys-heading">
      <h2 id="live-keys-heading">LIVE podcast keys</h2>
      <p>Leave a field blank to keep its key. Removing a saved key restores any server default.</p>
      {status && (
        <>
          <div role="status">
            <strong>Rex &amp; Nova · {status.voice === "assemblyai" ? "AssemblyAI" : status.voice === "edge" ? "Edge" : "OpenAI"} voices</strong>
            {status.requiredKeys.includes("agent") && <p>Add or unlock an OpenRouter key for dialogue.</p>}
            {status.requiredKeys.includes("tts") && <p>Add or unlock an OpenAI key, or switch to Edge.</p>}
            {status.requiredKeys.includes("assemblyai") && <p>Add an AssemblyAI key in Settings → Voice or switch to Edge.</p>}
            {!status.requiredKeys.length && <p>Required keys are configured. Provider access is untested.</p>}
            <p>This check uses no credits. LIVE can fall back to a paid dialogue model.</p>
          </div>
          {!secure ? (
            <p>Open Settings over HTTPS to manage credentials.</p>
          ) : !status.canSave ? (
            <p>Set LIVE_KEY_SECRET on the server before saving provider keys.</p>
          ) : null}
          <form onSubmit={submit} autoComplete="off" key={status.voice}>
            <fieldset disabled={saving || !secure}>
              {fields.map(([id, title, help]) => (
                <div key={id}>
                  <label htmlFor={"live-" + id}>{title}</label>
                  <small>{status.sources[id]}</small>
                  <input
                    type="password"
                    name={id}
                    id={"live-" + id}
                    disabled={!status.canSave}
                    autoComplete="new-password"
                    placeholder="Paste a new key"
                    spellCheck={false}
                    maxLength={4096}
                  />
                  <p>{help}</p>
                  {status.canSave &&
                    (status.sources[id] === "Saved for LIVE" || status.sources[id].startsWith("Locked")) && (
                      <label className={styles.remove}>
                        <input type="checkbox" name={"clear_" + id} /> Remove saved key
                      </label>
                    )}
                </div>
              ))}
              <label htmlFor="live-voice">Channel voices</label>
              <p>AssemblyAI · {status.sources.assemblyai}. Manage this key in Settings → Voice.</p>
              <select name="voice" id="live-voice" defaultValue={status.voice}>
                <option value="edge">Edge · current channel voices</option>
                <option value="assemblyai">AssemblyAI · billed by provider</option>
                <option value="openai">OpenAI · billed by provider</option>
              </select>
              <button type="submit">Save LIVE settings</button>
            </fieldset>
          </form>
        </>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
