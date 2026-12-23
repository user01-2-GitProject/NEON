"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type CloneVoice = {
  id: string;
  voice: string;
  name: string;
  consent: { speaker: string; statement: string; confirmed_at: string };
  created_at: string;
};
type Host = { name: string; voice: string };

// Owner tools for the show's cloned voices: upload a short recording of a
// real person (with their agreement), hear the clone, give it to a host, or
// remove it. Recordings stay private; only the show's owner sees this panel.
export default function VoiceClonesPanel({ showId, showTitle }: { showId: string; showTitle: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [voices, setVoices] = useState<CloneVoice[] | null>(null);
  const [hosts, setHosts] = useState<Host[]>([]);
  const [speaker, setSpeaker] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [audio, setAudio] = useState<{ id: string; url: string } | null>(null);

  const load = useCallback(async () => {
    const [v, s] = await Promise.all([
      fetch(`/api/shows/${showId}/voices`, { cache: "no-store" }),
      fetch(`/api/shows/${showId}/spec?format=json`, { cache: "no-store" }),
    ]);
    const vd = await v.json().catch(() => ({}));
    if (!v.ok) throw new Error(vd.error || "We couldn't load the voices.");
    setVoices(vd.voices || []);
    const sd = await s.json().catch(() => ({}));
    if (s.ok) setHosts(sd.spec?.hosts || []);
  }, [showId]);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [load]);

  async function run<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      return await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  async function upload() {
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Pick a recording first.");
    await run("upload", async () => {
      const form = new FormData();
      form.set("file", file);
      form.set("speaker", speaker.trim());
      form.set("name", speaker.trim());
      form.set("consent", consent ? "yes" : "no");
      const res = await fetch(`/api/shows/${showId}/voices`, { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Upload failed.");
      setSpeaker("");
      setConsent(false);
      if (fileRef.current) fileRef.current.value = "";
      await load();
      setNotice(`${data.voice.name}'s voice is ready. Press "Hear it" to check it, then give it to a host.`);
    });
  }

  async function hear(v: CloneVoice) {
    await run(`hear-${v.id}`, async () => {
      const res = await fetch(`/api/shows/${showId}/voices/${v.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The voice didn't answer. Try again in a minute.");
      if (audio) URL.revokeObjectURL(audio.url);
      setAudio({ id: v.id, url: URL.createObjectURL(await res.blob()) });
    });
  }

  async function giveToHost(v: CloneVoice, index: number) {
    await run(`host-${v.id}`, async () => {
      const got = await fetch(`/api/shows/${showId}/spec?format=json`, { cache: "no-store" });
      const data = await got.json().catch(() => ({}));
      if (!got.ok) throw new Error(data.error || "We couldn't load the show.");
      const spec = data.spec;
      spec.hosts = (spec.hosts || []).map((h: Host, i: number) => (i === index ? { ...h, voice: v.voice } : h));
      const res = await fetch(`/api/shows/${showId}/spec`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...(got.headers.get("etag") ? { "If-Match": got.headers.get("etag")! } : {}) },
        body: JSON.stringify({ spec }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "Saving the host's voice failed.");
      await load();
      setNotice(`${spec.hosts[index]?.name || "The host"} now reads in ${v.name}'s voice.`);
    });
  }

  async function remove(v: CloneVoice) {
    if (!window.confirm(`Remove ${v.name}'s cloned voice? The recording is deleted.`)) return;
    await run(`remove-${v.id}`, async () => {
      const res = await fetch(`/api/shows/${showId}/voices/${v.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Removing failed.");
      await load();
      setNotice(`${v.name}'s voice was removed.`);
    });
  }

  const who = speaker.trim() || "the speaker";
  return (
    <div className="panel" id="cloned-voices">
      <h2>Cloned voices</h2>
      <p className="muted">
        Let a host read in a real person&apos;s own voice. Upload 10 to 30 seconds of them talking clearly, with no music
        or other voices. Only you can hear or use these recordings, and a cloned voice reads only this show.
      </p>

      {voices === null ? (
        <p className="muted">Loading…</p>
      ) : voices.length === 0 ? (
        <p className="muted">No cloned voices yet.</p>
      ) : (
        <ul className="tricky-list">
          {voices.map((v) => {
            const usedBy = hosts.filter((h) => h.voice === v.voice).map((h) => h.name || "Host");
            return (
              <li key={v.id} className="tricky-row" style={{ flexWrap: "wrap", gap: 8 }}>
                <strong>{v.name}</strong>
                <span className="muted">
                  {usedBy.length ? `Reads as ${usedBy.join(" and ")}` : "Not given to a host yet"} · consent confirmed{" "}
                  {new Date(v.consent.confirmed_at).toLocaleDateString()}
                </span>
                <button className="secondary" onClick={() => hear(v)} disabled={busy !== null}>
                  {busy === `hear-${v.id}` ? "Warming up the voice…" : "Hear it"}
                </button>
                {hosts.map((h, i) =>
                  h.voice === v.voice ? null : (
                    <button key={i} className="secondary" onClick={() => giveToHost(v, i)} disabled={busy !== null}>
                      Use for {h.name || `host ${i + 1}`}
                    </button>
                  ),
                )}
                <button onClick={() => remove(v)} disabled={busy !== null} aria-label={`Remove ${v.name}'s voice`}>
                  Remove
                </button>
                {audio?.id === v.id ? <audio controls autoPlay src={audio.url} style={{ width: "100%" }} /> : null}
                <details style={{ width: "100%" }}>
                  <summary className="muted">Consent record</summary>
                  <p className="muted" style={{ fontSize: 12 }}>{v.consent.statement}</p>
                  <a href={`/api/shows/${showId}/voices/${v.id}`} target="_blank" rel="noreferrer">
                    Original recording
                  </a>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      <div style={{ marginTop: 12 }}>
        <label htmlFor="clone-speaker">Whose voice is it?</label>
        <input id="clone-speaker" value={speaker} onChange={(e) => setSpeaker(e.target.value)} placeholder="e.g. Cleo" maxLength={60} />
        <label htmlFor="clone-file">Recording</label>
        <input id="clone-file" ref={fileRef} type="file" accept="audio/*" />
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 8 }}>
          <input type="checkbox" style={{ width: "auto", marginTop: 3 }} checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>
            I confirm {who} is the person in this recording, that {who} agreed to have their voice cloned and used to read
            episodes of &quot;{showTitle}&quot;, and that I&apos;ll remove the voice if they change their mind.
          </span>
        </label>
        <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
          If you delete your NEON account while this voice is in the show, NEON keeps the voice and the recording with the show. Make sure {who} knows that.
        </p>
        <button onClick={upload} disabled={busy !== null || !speaker.trim() || !consent} style={{ marginTop: 8 }}>
          {busy === "upload" ? "Uploading…" : "Add voice"}
        </button>
        <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
          The first line in a cloned voice takes a minute or two while the voice wakes up. Every clip carries an
          inaudible watermark that marks it as made by AI.
        </p>
      </div>

      {notice ? <p className="success">{notice}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
