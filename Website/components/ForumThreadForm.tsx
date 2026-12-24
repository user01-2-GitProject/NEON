"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CATEGORIES } from "@/lib/forum";

// New-thread form. Posts to /api/forum/threads, then opens the new thread.
export default function ForumThreadForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("general");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/forum/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, category, body }),
      });
      const json = (await res.json().catch(() => ({}))) as { thread?: { id: string }; error?: string };
      if (!res.ok || !json.thread) throw new Error(json.error ?? "Couldn't post the thread. Try again.");
      router.push(`/forum/${json.thread.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="forum-card forum-form" onSubmit={submit}>
      <label htmlFor="forum-title">Title</label>
      <input id="forum-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="What do you want to talk about?" required />
      <label htmlFor="forum-category">Category</label>
      <select id="forum-category" value={category} onChange={(e) => setCategory(e.target.value)}>
        {CATEGORIES.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.label}
          </option>
        ))}
      </select>
      <label htmlFor="forum-body">Message</label>
      <textarea id="forum-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={10000} placeholder="Write your message" required />
      {error ? <p className="forum-error">{error}</p> : null}
      <div className="forum-actions" style={{ marginTop: 10 }}>
        <button className="forum-btn" type="submit" disabled={busy}>
          {busy ? "Posting…" : "Post thread"}
        </button>
      </div>
    </form>
  );
}
