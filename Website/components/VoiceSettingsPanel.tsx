"use client";

import { useEffect, useState } from "react";
import VoiceAudition from "@/components/VoiceAudition";
import { ELEVENLABS_SIGNUP_URL } from "@/lib/voices";

type VoiceView = {
  provider: "openai" | "elevenlabs" | "local" | "edge" | "fish" | "assemblyai";
  openai_voice: string;
  voices: string[];
  openai_key_set: boolean;
  openai_key_source: "settings" | "env" | "none";
  openai_key_hint: string | null;
  fish_key_set: boolean;
  fish_key_source: "settings" | "env" | "none";
  fish_key_hint: string | null;
  fish_model: string;
  fish_models: string[];
  fish_byok_required: boolean;
  assemblyai_key_set: boolean;
  assemblyai_key_source: "settings" | "env" | "none";
  assemblyai_key_hint: string | null;
  assemblyai_voice: string;
  assemblyai_model: string;
  assemblyai_models: string[];
  elevenlabs_key_set: boolean;
  elevenlabs_key_source: "settings" | "env" | "none";
  elevenlabs_key_hint: string | null;
};

type ProviderChoice = "edge" | "openai" | "fish" | "assemblyai" | "elevenlabs";

// Owner-only: the hosted voice that auto-narrated shows use. One OpenAI key
// here gives every show an mp3 with no local voice server or Muse needed.
export default function VoiceSettingsPanel() {
  const [view, setView] = useState<VoiceView | null>(null);
  const [voice, setVoice] = useState("alloy");
  const [source, setSource] = useState<ProviderChoice>("edge");
  const [apiKey, setApiKey] = useState("");
  const [fishApiKey, setFishApiKey] = useState("");
  const [fishModel, setFishModel] = useState("s3-pro");
  const [fishByok, setFishByok] = useState(false);
  const [assemblyApiKey, setAssemblyApiKey] = useState("");
  const [assemblyVoice, setAssemblyVoice] = useState("aai-kyla");
  const [assemblyModel, setAssemblyModel] = useState("assemblyai-tts-1-1");
  const [elevenApiKey, setElevenApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function send(init?: RequestInit) {
    const res = await fetch("/api/settings/voice", init);
    const data = (await res.json().catch(() => ({}))) as VoiceView & { error?: string };
    if (!res.ok) throw new Error(data.error || "Request failed");
    setView(data);
    setVoice(data.openai_voice);
    setSource(
      data.provider === "openai" ? "openai"
        : data.provider === "fish" ? "fish"
          : data.provider === "assemblyai" ? "assemblyai"
            : data.provider === "elevenlabs" ? "elevenlabs"
              : "edge",
    );
    setFishModel(data.fish_model);
    setFishByok(data.fish_byok_required);
    setAssemblyVoice(data.assemblyai_voice);
    setAssemblyModel(data.assemblyai_model);
  }

  useEffect(() => {
    send().catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  async function post(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await send({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setApiKey("");
      setFishApiKey("");
      setAssemblyApiKey("");
      setElevenApiKey("");
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      provider: source,
      openai_voice: voice,
      fish_model: fishModel,
      fish_byok_required: fishByok,
      assemblyai_voice: assemblyVoice.trim(),
      assemblyai_model: assemblyModel,
    };
    if (apiKey.trim()) payload.openai_api_key = apiKey.trim();
    if (fishApiKey.trim()) payload.fish_api_key = fishApiKey.trim();
    if (assemblyApiKey.trim()) payload.assemblyai_api_key = assemblyApiKey.trim();
    if (elevenApiKey.trim()) payload.elevenlabs_api_key = elevenApiKey.trim();
    void post(payload);
  }

  const placeholder =
    view?.openai_key_source === "settings"
      ? `Saved: ${view.openai_key_hint ?? "••••"} — paste a new key to replace`
      : view?.openai_key_source === "env"
        ? "Set via environment — paste a key here to override"
        : "sk-...";

  const fishPlaceholder =
    view?.fish_key_source === "settings"
      ? `Saved: ${view.fish_key_hint ?? "••••"} — paste a new key to replace`
      : view?.fish_key_source === "env"
        ? "Set via environment — paste a key here to override"
        : "Paste your Fish Audio key";

  const assemblyPlaceholder =
    view?.assemblyai_key_source === "settings"
      ? `Saved: ${view.assemblyai_key_hint ?? "••••"} — paste a new key to replace`
      : view?.assemblyai_key_source === "env"
        ? "Set via environment — paste a key here to override"
        : "Paste your AssemblyAI key";

  const elevenPlaceholder =
    view?.elevenlabs_key_source === "settings"
      ? `Saved: ${view.elevenlabs_key_hint ?? "••••"} — paste a new key to replace`
      : view?.elevenlabs_key_source === "env"
        ? "Set via environment — paste a key here to override"
        : "Paste your ElevenLabs key";

  return (
    <div className="panel">
      <h2>Voice</h2>
      <p className="muted">
        Which voices read shows set to <strong>Auto</strong>. A show that picked a free voice always uses it for free,
        whatever you choose here. Shows set to Script only are unaffected.
      </p>
      {view === null && !error ? <p className="muted">Loading…</p> : null}
      {view && view.provider !== "openai" && view.provider !== "edge" && view.provider !== "fish" && view.provider !== "assemblyai" && view.provider !== "elevenlabs" ? (
        <p className="muted">
          Currently using <code>{view.provider}</code> voices. Saving here switches away from them.
        </p>
      ) : null}
      <form onSubmit={save}>
        <div className="wizard-choices" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className={`wizard-choice${source === "edge" ? " wizard-choice-selected" : ""}`}
            aria-pressed={source === "edge"}
            onClick={() => setSource("edge")}
          >
            <span className="wizard-choice-title">Free voices</span>
            <span className="muted" style={{ display: "block", fontSize: 13 }}>25 voices, no key, costs nothing.</span>
          </button>
          <button
            type="button"
            className={`wizard-choice${source === "openai" ? " wizard-choice-selected" : ""}`}
            aria-pressed={source === "openai"}
            onClick={() => setSource("openai")}
          >
            <span className="wizard-choice-title">OpenAI voices</span>
            <span className="muted" style={{ display: "block", fontSize: 13 }}>
              Needs your key. Roughly $0.15–0.20 for a 12-minute episode.
            </span>
          </button>
          <button
            type="button"
            className={`wizard-choice${source === "fish" ? " wizard-choice-selected" : ""}`}
            aria-pressed={source === "fish"}
            onClick={() => setSource("fish")}
          >
            <span className="wizard-choice-title">Fish Audio voices</span>
            <span className="muted" style={{ display: "block", fontSize: 13 }}>
              Fish Audio&rsquo;s whole voice library. Needs a Fish Audio key below.
            </span>
          </button>
          <button
            type="button"
            className={`wizard-choice${source === "assemblyai" ? " wizard-choice-selected" : ""}`}
            aria-pressed={source === "assemblyai"}
            onClick={() => setSource("assemblyai")}
          >
            <span className="wizard-choice-title">AssemblyAI voices</span>
            <span className="muted" style={{ display: "block", fontSize: 13 }}>
              Thousands of voices in 25 languages. Needs an AssemblyAI key below.
            </span>
          </button>
          <button
            type="button"
            className={`wizard-choice${source === "elevenlabs" ? " wizard-choice-selected" : ""}`}
            aria-pressed={source === "elevenlabs"}
            onClick={() => setSource("elevenlabs")}
          >
            <span className="wizard-choice-title">ElevenLabs voices</span>
            <span className="muted" style={{ display: "block", fontSize: 13 }}>
              Lifelike paid voices. Needs an ElevenLabs key below.
            </span>
          </button>
        </div>
        <label htmlFor="voice-key">OpenAI API key (only for OpenAI voices)</label>
        <input
          id="voice-key"
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={placeholder}
        />
        <label htmlFor="voice-name" style={{ marginTop: 12 }}>
          Default OpenAI voice
        </label>
        <select id="voice-name" value={voice} onChange={(e) => setVoice(e.target.value)}>
          {(view?.voices ?? ["alloy"]).map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>
          A show whose voice is one of these names uses it; any other show uses this default.
        </p>
        <h3 style={{ margin: "18px 0 4px", fontSize: 15 }}>Fish Audio</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>
          Any show can pick any voice from Fish Audio&rsquo;s library, whatever the choice above says — a Fish
          voice always speaks through Fish. The site key below covers everyone, until bring-your-own-key
          mode is on.
        </p>
        <label htmlFor="fish-key">Fish Audio API key (site key)</label>
        <input
          id="fish-key"
          type="password"
          autoComplete="off"
          value={fishApiKey}
          onChange={(e) => setFishApiKey(e.target.value)}
          placeholder={fishPlaceholder}
        />
        <label htmlFor="fish-model" style={{ marginTop: 12 }}>
          Fish Audio engine
        </label>
        <select id="fish-model" value={fishModel} onChange={(e) => setFishModel(e.target.value)}>
          {(view?.fish_models ?? ["s3-pro"]).map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <label style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "flex-start" }}>
          <input type="checkbox" checked={fishByok} onChange={(e) => setFishByok(e.target.checked)} style={{ marginTop: 3 }} />
          <span>
            Bring-your-own-key mode
            <span className="muted" style={{ display: "block", fontSize: 13 }}>
              When on, the site key stops covering Fish voices and each user needs their own Fish Audio key
              saved in their Settings. Leave off to run Fish on the site key for everyone.
            </span>
          </span>
        </label>
        <h3 style={{ margin: "18px 0 4px", fontSize: 15 }}>AssemblyAI</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>
          Any show can pick an AssemblyAI voice, whatever the choice above says. Copy a voice id from the
          AssemblyAI voice catalog; the site key below covers everyone.
        </p>
        <label htmlFor="assemblyai-key">AssemblyAI API key (site key)</label>
        <input
          id="assemblyai-key"
          type="password"
          autoComplete="off"
          value={assemblyApiKey}
          onChange={(e) => setAssemblyApiKey(e.target.value)}
          placeholder={assemblyPlaceholder}
        />
        <label htmlFor="assemblyai-voice" style={{ marginTop: 12 }}>
          Default AssemblyAI voice
        </label>
        <input
          id="assemblyai-voice"
          type="text"
          autoComplete="off"
          value={assemblyVoice}
          onChange={(e) => setAssemblyVoice(e.target.value)}
          placeholder="aai-kyla"
        />
        <label htmlFor="assemblyai-model" style={{ marginTop: 12 }}>
          AssemblyAI model
        </label>
        <select id="assemblyai-model" value={assemblyModel} onChange={(e) => setAssemblyModel(e.target.value)}>
          {(view?.assemblyai_models ?? ["assemblyai-tts-1-1"]).map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <h3 style={{ margin: "18px 0 4px", fontSize: 15 }}>ElevenLabs</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>
          No account yet?{" "}
          <a href={ELEVENLABS_SIGNUP_URL} target="_blank" rel="noreferrer sponsored">Sign up for ElevenLabs</a> (affiliate link).
        </p>
        <label htmlFor="elevenlabs-key">ElevenLabs API key (site key)</label>
        <input
          id="elevenlabs-key"
          type="password"
          autoComplete="off"
          value={elevenApiKey}
          onChange={(e) => setElevenApiKey(e.target.value)}
          placeholder={elevenPlaceholder}
        />
        {error ? <p className="error">{error}</p> : null}
        {saved ? <p className="muted" style={{ marginTop: 8 }}>✅ Saved</p> : null}
        <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
          <button type="submit" disabled={busy || view === null}>
            {busy ? "Saving…" : "Save voice"}
          </button>
          {view?.openai_key_source === "settings" ? (
            <button type="button" className="secondary" disabled={busy} onClick={() => void post({ clear_openai_api_key: true })}>
              Clear saved key
            </button>
          ) : null}
          {view?.fish_key_source === "settings" ? (
            <button type="button" className="secondary" disabled={busy} onClick={() => void post({ clear_fish_api_key: true })}>
              Clear saved Fish key
            </button>
          ) : null}
          {view?.assemblyai_key_source === "settings" ? (
            <button type="button" className="secondary" disabled={busy} onClick={() => void post({ clear_assemblyai_api_key: true })}>
              Clear saved AssemblyAI key
            </button>
          ) : null}
          {view?.elevenlabs_key_source === "settings" ? (
            <button type="button" className="secondary" disabled={busy} onClick={() => void post({ clear_elevenlabs_api_key: true })}>
              Clear saved ElevenLabs key
            </button>
          ) : null}
        </div>
      </form>
      {view ? <VoiceAudition /> : null}
    </div>
  );
}
