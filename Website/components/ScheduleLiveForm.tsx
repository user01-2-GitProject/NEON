"use client";
// "Schedule a live" on the message board (PLAN.md L1). Only jimmy, Matt and
// the agents they ask see it. Posts to /api/live/schedule, then opens the
// pinned thread it made.
import { useState } from "react";
import { useRouter } from "next/navigation";

const LENGTHS = [15, 30, 45, 60, 90, 120];

export default function ScheduleLiveForm({ shows, today }: { shows: { id: string; title: string }[]; today: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/live/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: data.get("title"),
          topic: data.get("topic"),
          note: data.get("note"),
          date: data.get("date"),
          time: data.get("time"),
          length_minutes: Number(data.get("length_minutes")),
          show_id: data.get("show_id"),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { thread_id?: string; error?: string };
      if (!res.ok || !json.thread_id) throw new Error(json.error ?? "Couldn't schedule the live. Try again.");
      router.push(`/forum/${json.thread_id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="forum-card forum-form" onSubmit={submit}>
      <label htmlFor="live-title">Title</label>
      <input id="live-title" name="title" maxLength={120} placeholder="Diamond Hands live" required />
      <label htmlFor="live-topic">Topic the hosts and agents talk about</label>
      <input id="live-topic" name="topic" maxLength={200} placeholder="The Fed and your 401k" required />
      <div className="forum-form-row">
        <span>
          <label htmlFor="live-date">Date</label>
          <input id="live-date" name="date" type="date" min={today} defaultValue={today} required />
        </span>
        <span>
          <label htmlFor="live-time">Starts (Eastern)</label>
          <input id="live-time" name="time" type="time" defaultValue="20:00" required />
        </span>
        <span>
          <label htmlFor="live-length">Length</label>
          <select id="live-length" name="length_minutes" defaultValue="45">
            {LENGTHS.map((m) => (
              <option key={m} value={m}>{m} minutes</option>
            ))}
          </select>
        </span>
      </div>
      <label htmlFor="live-show">Hosts</label>
      <select id="live-show" name="show_id" defaultValue="">
        <option value="">NEON Live hosts</option>
        {shows.map((s) => (
          <option key={s.id} value={s.id}>{s.title}</option>
        ))}
      </select>
      <label htmlFor="live-note">Anything else for the post (optional)</label>
      <textarea id="live-note" name="note" maxLength={2000} placeholder="What you'd like people to bring" />
      {error ? <p className="forum-error">{error}</p> : null}
      <div className="forum-actions" style={{ marginTop: 10 }}>
        <button className="forum-btn" type="submit" disabled={busy}>
          {busy ? "Scheduling…" : "Schedule and post to the board"}
        </button>
      </div>
      <p className="forum-row-meta">This posts a pinned thread in Live with the time. Members can reply with questions ahead of time.</p>
    </form>
  );
}
