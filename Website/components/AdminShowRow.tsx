"use client";

// One show on the admin page: its schedule, plays, platform links, genres,
// NEON-official badge and Muse flag. Saves through PATCH /api/shows/[id],
// which only approved owners may call.

import Link from "next/link";
import { useState } from "react";

export type AdminShowRowData = {
  id: string;
  title: string;
  /** Colour class (admin.css) shared with the show's grid entries. */
  colour: string;
  schedule: string;
  nextRun: string | null;
  active: boolean;
  isPublic: boolean;
  owner: string | null;
  episodes: number;
  lastAired: string | null;
  plays: number;
  official: boolean;
  /** null until migration 0013 adds the column. */
  muse: boolean | null;
  genres: string[];
  apple: string | null;
  spotify: string | null;
};

const MAX_GENRES = 3;

export default function AdminShowRow({ show, genreOptions }: { show: AdminShowRowData; genreOptions: { slug: string; label: string }[] }) {
  const [apple, setApple] = useState(show.apple ?? "");
  const [spotify, setSpotify] = useState(show.spotify ?? "");
  const [genres, setGenres] = useState<string[]>(show.genres);
  const [official, setOfficial] = useState(show.official);
  const [muse, setMuse] = useState(show.muse);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // What the server last confirmed, so "Save" lights up only for real changes.
  const [saved, setSaved] = useState({ apple: show.apple ?? "", spotify: show.spotify ?? "", genres: show.genres, official: show.official, muse: show.muse });

  const dirty =
    apple !== saved.apple ||
    spotify !== saved.spotify ||
    official !== saved.official ||
    muse !== saved.muse ||
    genres.join(",") !== saved.genres.join(",");

  function toggleGenre(slug: string) {
    setNote(null);
    setGenres((current) => {
      if (current.includes(slug)) return current.filter((g) => g !== slug);
      if (current.length >= MAX_GENRES) {
        setNote({ ok: false, text: `A show can have at most ${MAX_GENRES} genres. Untick one first.` });
        return current;
      }
      return [...current, slug];
    });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNote(null);
    const body: Record<string, unknown> = { apple_podcasts_url: apple, spotify_url: spotify, genres, is_official: official };
    if (muse !== null && muse !== saved.muse) body.made_with_muse = muse;
    try {
      const res = await fetch(`/api/shows/${show.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "That didn't save. Try again.");
      setSaved({ apple, spotify, genres, official, muse });
      setNote({ ok: true, text: "Saved." });
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={`admin-show ${show.colour}${show.active ? "" : " paused"}`}>
      <summary>
        <span className="admin-show-title">
          {show.title}
          {official ? <span className="admin-chip">Official</span> : null}
          {muse ? <span className="admin-muse" aria-label="made in Muse">M</span> : null}
          {!show.active ? <span className="admin-chip warn">Paused</span> : null}
        </span>
        <span className="admin-show-meta muted">
          {show.schedule}
          {show.nextRun ? ` · next ${show.nextRun}` : ""} · {show.plays.toLocaleString("en-US")} plays
        </span>
      </summary>
      <form onSubmit={save} className="admin-show-form">
        <dl className="admin-facts">
          <div><dt>Owner</dt><dd>{show.owner || "—"}</dd></div>
          <div><dt>Episodes aired</dt><dd>{show.episodes}</dd></div>
          <div><dt>Last aired</dt><dd>{show.lastAired || "—"}</dd></div>
          <div><dt>Plays</dt><dd>{show.plays.toLocaleString("en-US")}</dd></div>
          <div><dt>Listed publicly</dt><dd>{show.isPublic ? "Yes" : "No"}</dd></div>
        </dl>
        <p className="admin-links-row">
          <Link href={`/shows/${show.id}`} className="btn secondary">Open show</Link>
          <Link href={`/shows/${show.id}/edit#schedule`} className="btn secondary">Edit schedule</Link>
        </p>

        <fieldset>
          <legend>Where it&apos;s published</legend>
          <label htmlFor={`apple-${show.id}`}>Apple Podcasts page</label>
          <input id={`apple-${show.id}`} type="url" inputMode="url" placeholder="https://podcasts.apple.com/us/podcast/…" value={apple} onChange={(e) => setApple(e.target.value)} />
          <label htmlFor={`spotify-${show.id}`}>Spotify page</label>
          <input id={`spotify-${show.id}`} type="url" inputMode="url" placeholder="https://open.spotify.com/show/…" value={spotify} onChange={(e) => setSpotify(e.target.value)} />
        </fieldset>

        <fieldset>
          <legend>Genres (up to {MAX_GENRES})</legend>
          <div className="admin-genres">
            {genreOptions.map((g) => (
              <label key={g.slug} className="admin-check">
                <input type="checkbox" checked={genres.includes(g.slug)} onChange={() => toggleGenre(g.slug)} /> {g.label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Badges</legend>
          <label className="admin-check">
            <input type="checkbox" checked={official} onChange={(e) => setOfficial(e.target.checked)} /> NEON-official show
          </label>
          {muse === null ? (
            <p className="muted">The Muse marker turns on once the site&apos;s database update is applied.</p>
          ) : (
            <label className="admin-check">
              <input type="checkbox" checked={muse} onChange={(e) => setMuse(e.target.checked)} /> Made in Muse (shows an M on the schedule)
            </label>
          )}
        </fieldset>

        <button type="submit" className="btn primary" disabled={busy || !dirty}>{busy ? "Saving…" : "Save"}</button>
        {note ? <p className={note.ok ? "muted" : "error"} role="status">{note.text}</p> : null}
      </form>
    </details>
  );
}
