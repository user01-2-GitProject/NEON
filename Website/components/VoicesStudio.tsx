"use client";

import { useEffect, useMemo, useState } from "react";
import { useHearVoice } from "@/components/useHearVoice";
import VoiceWordChips from "@/components/VoiceWordChips";
import { describedLabel, voiceBy, voiceFits, voiceWordList, type CatalogVoice } from "@/lib/voices";

const providers = {
  openai: "OpenAI",
  assemblyai: "AssemblyAI",
  elevenlabs: "ElevenLabs",
  fish: "Fish Audio",
};
type Provider = keyof typeof providers;
type MyVoice = { id: string; label: string };
type Status = { canSave: boolean; saved: Record<string, boolean>; voices: MyVoice[] };
type ShowVoice = { id: string; title: string; voice: string | null; voiceLabel: string; canEdit: boolean };
const endpoint = "/api/me/voice-keys";
const sourceNames: Record<string, string> = {
  edge: "Free voices",
  kokoro: "Free voices",
  pocket: "NEON voices",
  openai: "OpenAI",
  assemblyai: "AssemblyAI",
  elevenlabs: "ElevenLabs",
  fish: "Fish Audio",
};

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

function put(body: object) {
  return requestStatus({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export default function VoicesStudio({ shows }: { shows: ShowVoice[] }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const { sample, hear, buttonText } = useHearVoice();

  useEffect(() => {
    const { protocol, hostname } = window.location;
    if (protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
      setError("Open this page over HTTPS or on localhost to manage your voices.");
      return;
    }
    const controller = new AbortController();
    requestStatus({ signal: controller.signal })
      .then(setStatus)
      .catch(() => {
        if (!controller.signal.aborted) setError("Couldn’t load your voices. Reload to try again.");
      });
    return () => controller.abort();
  }, []);

  async function send(body: object, done: string, form?: HTMLFormElement) {
    if (busy) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      setStatus(await put(body));
      form?.reset();
      setMessage(done);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Couldn’t update your voices. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const hearButton = (id: string, label: string) => (
    <button type="button" className="secondary" disabled={sample?.voice === id && sample.state === "loading"} aria-label={`Hear ${label}`} onClick={() => void hear(id, label)}>
      {buttonText(id)}
    </button>
  );
  const sampleError = (id: string) =>
    sample?.state === "error" && sample.voice === id ? <p className="muted" style={{ fontSize: 12 }}>{sample.message}</p> : null;

  return (
    <>
      <nav className="voices-nav" aria-label="Voice sections" style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0 16px" }}>
        <a className="btn secondary" href="#your-voices">Your voices</a>
        <a className="btn secondary" href="#shows">Your shows</a>
        <a className="btn secondary" href="#browse">Browse voices</a>
        <a className="btn secondary" href="#keys">Provider keys</a>
      </nav>
      {error && <p role="alert" className="error">{error}</p>}
      <p role="status" className="muted">{status ? message : !error && "Loading your voices…"}</p>

      <section id="your-voices" className="panel">
        <h2>Your voices</h2>
        <p className="muted">
          Made a voice at OpenAI, AssemblyAI, ElevenLabs or Fish Audio? Paste the sample code they give you. NEON reads
          the key and the voice out of it (it never runs the code), saves the key encrypted, and adds the voice here
          and to every show’s Voice menu.
        </p>
        {status && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const code = (form.elements.namedItem("voice-code") as HTMLTextAreaElement).value;
              const name = (form.elements.namedItem("voice-code-name") as HTMLInputElement).value;
              void send({ code, name }, "Voice added. Pick it in any show’s Voice menu under Your voices.", form);
            }}
          >
            <label htmlFor="voice-code-name">Voice name</label>
            <input id="voice-code-name" placeholder="e.g. Never Hurt a Fly narrator" disabled={busy} />
            <label htmlFor="voice-code" style={{ marginTop: 8, display: "block" }}>Provider code</label>
            <textarea id="voice-code" required rows={7} spellCheck={false} disabled={busy || !status.canSave} placeholder="Paste the code here" style={{ width: "100%", fontFamily: "monospace" }} />
            <button type="submit" style={{ marginTop: 8 }} disabled={busy || !status.canSave}>Add voice</button>
            {!status.canSave && <p className="muted">Saving keys is currently unavailable.</p>}
          </form>
        )}
        {status && status.voices.length === 0 && <p className="muted" style={{ marginTop: 12 }}>No voices of your own yet.</p>}
        {status && status.voices.length > 0 && (
          <ul style={{ listStyle: "none", padding: 0, marginTop: 16 }}>
            {status.voices.map((v) => (
              <li key={v.id} style={{ padding: "10px 0", borderTop: "1px solid var(--line, #333)" }}>
                <strong>{v.label}</strong> <span className="muted" style={{ fontSize: 12 }}>{v.id}</span>
                <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                  {hearButton(v.id, v.label)}
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => {
                      const label = window.prompt("New name for this voice", v.label);
                      if (label?.trim()) void send({ renameVoice: v.id, label }, "Voice renamed.");
                    }}
                  >
                    Rename
                  </button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => void send({ removeVoice: v.id }, "Voice removed.")}>
                    Remove
                  </button>
                </div>
                {sampleError(v.id)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="shows" className="panel">
        <h2>Your shows</h2>
        {shows.length === 0 ? (
          <p className="muted">You haven’t made a show yet.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0 }}>
            {shows.map((s) => (
              <li key={s.id} style={{ padding: "10px 0", borderTop: "1px solid var(--line, #333)" }}>
                <strong>{s.title}</strong>
                <div className="muted" style={{ fontSize: 13 }}>
                  Voice: {status?.voices.find((v) => v.id === s.voice)?.label ?? s.voiceLabel}
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                  {s.voice && !/^clone:/i.test(s.voice) ? hearButton(s.voice, s.voiceLabel) : null}
                  {s.canEdit ? <a className="btn secondary" href={`/shows/${s.id}/edit`}>Change voice</a> : null}
                </div>
                {s.voice ? sampleError(s.voice) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <VoiceBrowser hearButton={hearButton} sampleError={sampleError} />

      <section id="keys" className="panel">
        <h2>Provider keys</h2>
        <p className="muted">
          On any plan, your provider bills you for voices you use with your key, including samples. Removing a key
          restores network access for Glow members and admins. Otherwise, choose a free voice.
        </p>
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
                  const key = (form.elements.namedItem(id) as HTMLInputElement).value.trim();
                  if (!key) return setError("Enter a key before saving.");
                  void send({ provider, key }, providers[provider] + " key saved.", form);
                }}
              >
                <label htmlFor={id}>
                  {providers[provider]} API key · {saved ? "Saved" : "Not saved"}
                </label>
                <input id={id} type="password" autoComplete="off" required disabled={busy || !status.canSave} placeholder={saved ? "Paste a replacement key" : "Paste your key"} />
                <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                  <button type="submit" disabled={busy || !status.canSave}>{saved ? "Replace key" : "Save key"}</button>
                  {saved && (
                    <button type="button" className="secondary" disabled={busy} onClick={() => void send({ provider, key: null }, providers[provider] + " key removed.")}>
                      Remove key
                    </button>
                  )}
                </div>
              </form>
            );
          })}
      </section>
    </>
  );
}

function VoiceBrowser({
  hearButton,
  sampleError,
}: {
  hearButton: (id: string, label: string) => React.ReactNode;
  sampleError: (id: string) => React.ReactNode;
}) {
  const [voices, setVoices] = useState<CatalogVoice[] | null>(null);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [gender, setGender] = useState("");
  const [words, setWords] = useState<string[]>([]);
  const [mayDescribe, setMayDescribe] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    fetch("/api/voices", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        setVoices(Array.isArray(data?.voices) ? data.voices : []);
        setMayDescribe(data?.can_describe === true);
      })
      .catch(() => setVoices([]));
  }, []);
  async function describe(id: string, text: string) {
    setProblem("");
    const res = await fetch("/api/voices", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, words: text }) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) return setProblem(data?.error || "That didn't save. Try again.");
    setVoices((list) => (list ?? []).map((v) => (v.id === id ? { ...v, sounds: data.sounds } : v)));
    setEditing(null);
  }
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (voices ?? []).filter(
      (v) =>
        (!source || v.source === source) &&
        (!gender || v.gender === gender) &&
        voiceFits(v, words) &&
        (!q || `${v.label} ${voiceWordList(v).join(" ")}`.toLowerCase().includes(q)),
    );
  }, [voices, query, source, gender, words]);
  const sources = [...new Set((voices ?? []).map((v) => v.source))];
  return (
    <section id="browse" className="panel">
      <h2>Browse voices</h2>
      <p className="muted">Every voice you can use right now. Tap ▶ to hear one, then pick it in a show’s Voice menu.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input aria-label="Search voices" placeholder="Search: British, warm, deep…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Provider" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">All providers</option>
          {sources.map((s) => (
            <option key={s} value={s}>{sourceNames[s] ?? s}</option>
          ))}
        </select>
        <select aria-label="Voice type" value={gender} onChange={(e) => setGender(e.target.value)}>
          <option value="">Any voice</option>
          <option value="woman">Women’s voices</option>
          <option value="man">Men’s voices</option>
        </select>
      </div>
      <VoiceWordChips voices={voices ?? []} picked={words} onPick={setWords} />
      {voices === null ? (
        <p className="muted">Loading voices…</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, marginTop: 12, maxHeight: 520, overflowY: "auto" }}>
          {shown.map((v) => (
            <li key={v.id} style={{ padding: "8px 0", borderTop: "1px solid var(--line, #333)", display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
              <div>
                {/* A line never ends on a bar. */}
                <div>{describedLabel(v).replaceAll(" | ", " |\u00a0")}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {sourceNames[v.source] ?? v.source}
                  {voiceBy(v.id) ? ` · ${voiceBy(v.id)}` : ""}
                  {mayDescribe && editing !== v.id ? (
                    <> · <button type="button" className="linklike" style={{ font: "inherit" }} onClick={() => { setProblem(""); setEditing(v.id); }}>Change words</button></>
                  ) : null}
                </div>
                {editing === v.id ? (
                  <form
                    style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}
                    onSubmit={(e) => { e.preventDefault(); void describe(v.id, String(new FormData(e.currentTarget).get("words") ?? "")); }}
                  >
                    <input name="words" aria-label={`Words for ${v.label}`} defaultValue={(v.sounds ?? []).join(", ")} placeholder="American, deep, raspy" autoFocus style={{ flex: "1 1 160px" }} />
                    <button type="submit">Save</button>
                    <button type="button" className="secondary" onClick={() => setEditing(null)}>Cancel</button>
                    {problem ? <span className="error" style={{ flexBasis: "100%", fontSize: 13 }}>{problem}</span> : null}
                  </form>
                ) : null}
                {sampleError(v.id)}
              </div>
              {hearButton(v.id, v.label)}
            </li>
          ))}
          {shown.length === 0 && <li className="muted">No voices match.</li>}
        </ul>
      )}
    </section>
  );
}
