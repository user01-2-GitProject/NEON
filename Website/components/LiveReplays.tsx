"use client";
// "Previously recorded live" on the LIVE tab (PLAN.md L3/L4). Everyone sees
// the approved replays; pressing one plays it over the desk (LiveDeskView
// listens for REPLAY_EVENT). Owners also get "Add a replay": the cropped
// screen recording uploads in parts, waits as a draft, and goes up on Approve.
import { useRef, useState } from "react";

export const REPLAY_EVENT = "neon-live-replay";
export const REPLAY_TAG = "Previously recorded live";

export type ReplayCard = {
  id: string;
  title: string;
  topic: string | null;
  recorded_on: string | null;
  duration_seconds: number | null;
  status: "uploading" | "draft" | "approved";
  has_poster: boolean;
  created_at: string;
};

export function playReplay(replay: ReplayCard) {
  window.dispatchEvent(new CustomEvent<ReplayCard>(REPLAY_EVENT, { detail: replay }));
}

export function replayLength(seconds: number | null): string | null {
  if (!seconds) return null;
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} hr ${rest} min` : `${minutes / 60} hr`;
}

export function replayDay(replay: Pick<ReplayCard, "recorded_on" | "created_at">): string {
  const day = replay.recorded_on ?? replay.created_at.slice(0, 10);
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export const posterUrl = (id: string) => `/api/live/replays/${id}/poster`;

function ReplayTile({ replay }: { replay: ReplayCard }) {
  const length = replayLength(replay.duration_seconds);
  return (
    <button type="button" className="live-replay-card" onClick={() => playReplay(replay)} aria-label={`Play ${replay.title}, ${REPLAY_TAG}`}>
      <span className="live-replay-thumb">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {replay.has_poster ? <img src={posterUrl(replay.id)} alt="" loading="lazy" /> : <span className="live-replay-thumb-blank" aria-hidden />}
        <span className="live-replay-tag">{REPLAY_TAG}</span>
        <span className="live-replay-play" aria-hidden>▶</span>
      </span>
      <span className="live-replay-text">
        <strong className="show-title-text">{replay.title}</strong>
        {replay.topic ? <span className="description-text">{replay.topic}</span> : null}
        <span className="muted">{[replayDay(replay), length].filter(Boolean).join(" · ")}</span>
      </span>
    </button>
  );
}

// Reads the length and grabs a frame for the picture, in the browser.
async function readVideo(file: File): Promise<{ duration: number | null; poster: Blob | null }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "metadata";
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("unreadable"));
      setTimeout(() => reject(new Error("slow")), 15000);
    });
    const duration = Number.isFinite(video.duration) ? Math.round(video.duration) : null;
    let poster: Blob | null = null;
    try {
      video.currentTime = Math.min(duration ? duration * 0.1 : 5, 60);
      await new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve();
        setTimeout(() => reject(new Error("slow")), 15000);
      });
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 960 / (video.videoWidth || 960));
      canvas.width = Math.round((video.videoWidth || 960) * scale);
      canvas.height = Math.round((video.videoHeight || 540) * scale);
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      poster = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    } catch {
      poster = null;
    }
    return { duration, poster };
  } catch {
    return { duration: null, poster: null };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function send(url: string, init: RequestInit): Promise<Response> {
  let last: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      last = await fetch(url, init);
      if (last.ok || (last.status >= 400 && last.status < 500)) return last;
    } catch {
      last = null;
    }
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  if (last) return last;
  throw new Error("The connection dropped. Please try again.");
}

async function errorText(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return body?.error || "Something went wrong. Please try again.";
}

function OwnerReplays({ initial, onChange }: { initial: ReplayCard[]; onChange: (list: ReplayCard[]) => void }) {
  const [list, setList] = useState(initial);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

  function update(next: ReplayCard[]) {
    setList(next);
    onChange(next);
  }

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("video");
    if (!(file instanceof File) || file.size === 0) return setMessage("Pick the recording first.");
    const title = String(data.get("title") || "").trim();
    if (!title) return setMessage("Give it a title first.");
    setMessage("Reading the recording…");
    const { duration, poster } = await readVideo(file);
    const type = file.type || (file.name.toLowerCase().endsWith(".mov") ? "video/quicktime" : file.name.toLowerCase().endsWith(".webm") ? "video/webm" : "video/mp4");
    const start = await send("/api/live/replays", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, topic: data.get("topic"), recorded_on: data.get("recorded_on"), content_type: type, byte_size: file.size }),
    });
    if (!start.ok) return setMessage(await errorText(start));
    const { id, part_size, parts } = (await start.json()) as { id: string; part_size: number; parts: number };
    const done: { partNumber: number; etag: string }[] = [];
    setProgress({ done: 0, total: parts });
    setMessage("");
    for (let n = 1; n <= parts; n++) {
      const res = await send(`/api/live/replays/${id}/parts/${n}`, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: file.slice((n - 1) * part_size, Math.min(file.size, n * part_size)),
      });
      if (!res.ok) {
        setProgress(null);
        return setMessage(`Part ${n} of ${parts} didn't go up: ${await errorText(res)}`);
      }
      done.push(await res.json());
      setProgress({ done: n, total: parts });
    }
    const finish = await send(`/api/live/replays/${id}/complete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ parts: done, duration_seconds: duration }),
    });
    setProgress(null);
    if (!finish.ok) return setMessage(await errorText(finish));
    let { replay } = (await finish.json()) as { replay: ReplayCard };
    if (poster) {
      const pic = await send(`/api/live/replays/${id}/poster`, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: poster });
      if (pic.ok) replay = ((await pic.json()) as { replay: ReplayCard }).replay;
    }
    update([replay, ...list]);
    form.current?.reset();
    setMessage("Saved as a draft. Watch it, then press Approve to put it on the LIVE tab.");
  }

  async function setStatus(replay: ReplayCard, status: "approved" | "draft") {
    setBusy(replay.id);
    const res = await send(`/api/live/replays/${replay.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setBusy(null);
    if (!res.ok) return setMessage(await errorText(res));
    const { replay: next } = (await res.json()) as { replay: ReplayCard };
    update(list.map((r) => (r.id === next.id ? next : r)));
  }

  const waiting = list.filter((r) => r.status !== "approved");
  const approved = list.filter((r) => r.status === "approved");

  return (
    <section className="live-section live-replay-owner" aria-label="Add a replay">
      <h3>Add a replay</h3>
      <form ref={form} className="live-replay-form" onSubmit={upload}>
        <label>
          <span>Recording (MP4, MOV or WebM)</span>
          <input name="video" type="file" accept="video/mp4,video/quicktime,video/webm" disabled={Boolean(progress)} />
        </label>
        <label>
          <span>Title</span>
          <input name="title" maxLength={120} placeholder="Diamond Hands live" disabled={Boolean(progress)} />
        </label>
        <label>
          <span>Topic</span>
          <input name="topic" maxLength={200} placeholder="What the hosts and agents talked about" disabled={Boolean(progress)} />
        </label>
        <label>
          <span>Recorded on</span>
          <input name="recorded_on" type="date" defaultValue={today} disabled={Boolean(progress)} />
        </label>
        <button type="submit" className="btn" disabled={Boolean(progress)}>Upload as a draft</button>
      </form>
      {progress ? (
        <div className="live-replay-progress" role="status" aria-live="polite">
          <span>Uploading part {progress.done} of {progress.total}. Keep this page open.</span>
          <progress value={progress.done} max={progress.total} />
        </div>
      ) : null}
      {message ? <p className="live-replay-message" aria-live="polite">{message}</p> : null}

      {waiting.length ? (
        <ul className="live-replay-drafts">
          {waiting.map((r) => (
            <li key={r.id}>
              <span>
                <strong>{r.title}</strong>
                <span className="muted">{r.status === "uploading" ? "Upload didn't finish. Upload the file again." : `Draft · ${replayDay(r)}`}</span>
              </span>
              {r.status === "draft" ? (
                <span className="live-replay-actions">
                  <button type="button" className="btn secondary" onClick={() => playReplay(r)}>Watch</button>
                  <button type="button" className="btn" disabled={busy === r.id} onClick={() => setStatus(r, "approved")}>Approve</button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {approved.length ? (
        <ul className="live-replay-drafts">
          {approved.map((r) => (
            <li key={r.id}>
              <span>
                <strong>{r.title}</strong>
                <span className="muted">On the LIVE tab · {replayDay(r)}</span>
              </span>
              <span className="live-replay-actions">
                <button type="button" className="btn secondary" disabled={busy === r.id} onClick={() => setStatus(r, "draft")}>Hide</button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export default function LiveReplays({ replays, isOwner }: { replays: ReplayCard[]; isOwner: boolean }) {
  const [all, setAll] = useState(replays);
  const shown = all.filter((r) => r.status === "approved");
  return (
    <>
      {shown.length ? (
        <section className="live-section" aria-labelledby="live-replays-heading">
          <h2 id="live-replays-heading">{REPLAY_TAG}</h2>
          <div className="live-replay-row">
            {shown.map((r) => <ReplayTile key={r.id} replay={r} />)}
          </div>
        </section>
      ) : null}
      {isOwner ? <OwnerReplays initial={all} onChange={setAll} /> : null}
    </>
  );
}
