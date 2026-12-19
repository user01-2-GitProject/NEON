"use client";

// Owner-only: paste the show's Apple Podcasts and Spotify pages so its
// public show, listen, and episode pages carry "Listen on" buttons.

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ListenLinksForm({ showId, initialApple, initialSpotify }: {
  showId: string;
  initialApple: string | null;
  initialSpotify: string | null;
}) {
  const router = useRouter();
  const [apple, setApple] = useState(initialApple ?? "");
  const [spotify, setSpotify] = useState(initialSpotify ?? "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/shows/${showId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apple_podcasts_url: apple, spotify_url: spotify }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "That didn't save. Try again.");
      setNote({ ok: true, text: "Saved. Public show, listen, and episode pages use these links." });
      router.refresh();
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="listen-links-form">
      <summary className="btn secondary">🎧 Apple &amp; Spotify links</summary>
      <form onSubmit={save}>
        <p className="muted" style={{ marginTop: 8 }}>
          Once the show is listed, paste its pages here. Leave a box empty if it isn&apos;t listed there yet.
        </p>
        <label htmlFor={`apple-${showId}`}>Apple Podcasts page</label>
        <input id={`apple-${showId}`} type="url" inputMode="url" placeholder="https://podcasts.apple.com/us/podcast/…" value={apple} onChange={(e) => setApple(e.target.value)} />
        <label htmlFor={`spotify-${showId}`}>Spotify page</label>
        <input id={`spotify-${showId}`} type="url" inputMode="url" placeholder="https://open.spotify.com/show/…" value={spotify} onChange={(e) => setSpotify(e.target.value)} />
        <button type="submit" className="btn primary" disabled={busy} style={{ marginTop: 8 }}>{busy ? "Saving…" : "Save links"}</button>
        {note ? <p className={note.ok ? "muted" : "error"} role="status">{note.text}</p> : null}
      </form>
    </details>
  );
}
