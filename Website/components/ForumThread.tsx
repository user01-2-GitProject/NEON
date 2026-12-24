"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CATEGORIES, categoryLabel, type ForumReply, type ForumThread as Thread } from "@/lib/forum";
import { shortDate } from "@/lib/format-date";

async function call(url: string, method: string, body?: unknown): Promise<void> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(json.error ?? "Something went wrong. Try again.");
  }
}

// One thread with its replies. Signed-in users reply; authors edit or delete
// their own posts; owners can pin, hide and remove anything.
export default function ForumThread({
  thread,
  replies,
  viewerId,
  isOwner,
}: {
  thread: Thread;
  replies: ForumReply[];
  viewerId: string | null;
  isOwner: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingThread, setEditingThread] = useState(false);
  const [title, setTitle] = useState(thread.title);
  const [category, setCategory] = useState(thread.category);
  const [threadBody, setThreadBody] = useState(thread.body);
  const [replyBody, setReplyBody] = useState("");
  const [editingReply, setEditingReply] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");

  async function run(action: () => Promise<void>, after?: () => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      after?.();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const isMine = (userId: string) => viewerId !== null && userId === viewerId;

  return (
    <div>
      <article className="forum-card">
        {thread.hidden ? <p className="forum-hidden-note">Hidden from the board (visible to owners only).</p> : null}
        {editingThread ? (
          <form
            className="forum-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => call(`/api/forum/threads/${thread.id}`, "PATCH", { title, category, body: threadBody }), () => setEditingThread(false));
            }}
          >
            <label htmlFor="edit-title">Title</label>
            <input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required />
            <label htmlFor="edit-category">Category</label>
            <select id="edit-category" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.label}
                </option>
              ))}
            </select>
            <label htmlFor="edit-body">Message</label>
            <textarea id="edit-body" value={threadBody} onChange={(e) => setThreadBody(e.target.value)} maxLength={10000} required />
            <div className="forum-actions" style={{ marginTop: 10 }}>
              <button className="forum-btn" type="submit" disabled={busy}>
                Save
              </button>
              <button type="button" onClick={() => setEditingThread(false)} disabled={busy}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="forum-post-meta">
              {thread.pinned ? <span className="forum-tag">Pinned</span> : null}
              <span className="genre-tag">{categoryLabel(thread.category)}</span>
              <span>
                {thread.author} · {shortDate(thread.created_at)}
              </span>
            </p>
            <h1 className="forum-title">{thread.title}</h1>
            <p className="forum-body">{thread.body}</p>
            <div className="forum-actions">
              {isMine(thread.user_id) ? (
                <>
                  <button type="button" onClick={() => setEditingThread(true)} disabled={busy}>
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm("Delete this thread and all its replies?")) void run(() => call(`/api/forum/threads/${thread.id}`, "DELETE"), () => router.push("/forum"));
                    }}
                  >
                    Delete
                  </button>
                </>
              ) : null}
              {isOwner ? (
                <>
                  <button type="button" disabled={busy} onClick={() => void run(() => call(`/api/forum/threads/${thread.id}`, "PATCH", { pinned: !thread.pinned }))}>
                    {thread.pinned ? "Unpin" : "Pin"}
                  </button>
                  <button type="button" disabled={busy} onClick={() => void run(() => call(`/api/forum/threads/${thread.id}`, "PATCH", { hidden: !thread.hidden }))}>
                    {thread.hidden ? "Unhide" : "Hide"}
                  </button>
                  {!isMine(thread.user_id) ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm("Delete this thread and all its replies?")) void run(() => call(`/api/forum/threads/${thread.id}`, "DELETE"), () => router.push("/forum"));
                      }}
                    >
                      Delete
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>
          </>
        )}
      </article>

      <h2 className="forum-row-meta" style={{ margin: "0 0 10px" }}>
        {replies.length} {replies.length === 1 ? "reply" : "replies"}
      </h2>
      {replies.map((r) => (
        <article className="forum-card" key={r.id}>
          {r.hidden ? <p className="forum-hidden-note">Hidden from the board (visible to owners only).</p> : null}
          <p className="forum-post-meta">
            <span>{r.author}</span>
            <span>· {shortDate(r.created_at)}</span>
          </p>
          {editingReply === r.id ? (
            <form
              className="forum-form"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => call(`/api/forum/replies/${r.id}`, "PATCH", { body: replyDraft }), () => setEditingReply(null));
              }}
            >
              <textarea value={replyDraft} onChange={(e) => setReplyDraft(e.target.value)} maxLength={5000} aria-label="Edit reply" required />
              <div className="forum-actions" style={{ marginTop: 10 }}>
                <button className="forum-btn" type="submit" disabled={busy}>
                  Save
                </button>
                <button type="button" onClick={() => setEditingReply(null)} disabled={busy}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              <p className="forum-body">{r.body}</p>
              {isMine(r.user_id) || isOwner ? (
                <div className="forum-actions">
                  {isMine(r.user_id) ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setReplyDraft(r.body);
                          setEditingReply(r.id);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm("Delete this reply?")) void run(() => call(`/api/forum/replies/${r.id}`, "DELETE"));
                        }}
                      >
                        Delete
                      </button>
                    </>
                  ) : null}
                  {isOwner ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => void run(() => call(`/api/forum/replies/${r.id}`, "PATCH", { hidden: !r.hidden }))}>
                        {r.hidden ? "Unhide" : "Hide"}
                      </button>
                      {!isMine(r.user_id) ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm("Delete this reply?")) void run(() => call(`/api/forum/replies/${r.id}`, "DELETE"));
                          }}
                        >
                          Delete
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </article>
      ))}

      {viewerId ? (
        <form
          className="forum-card forum-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => call(`/api/forum/threads/${thread.id}/replies`, "POST", { body: replyBody }), () => setReplyBody(""));
          }}
        >
          <label htmlFor="forum-reply">Add a reply</label>
          <textarea id="forum-reply" value={replyBody} onChange={(e) => setReplyBody(e.target.value)} maxLength={5000} placeholder="Write a reply" required />
          <div className="forum-actions" style={{ marginTop: 10 }}>
            <button className="forum-btn" type="submit" disabled={busy}>
              {busy ? "Posting…" : "Post reply"}
            </button>
          </div>
        </form>
      ) : (
        <p className="forum-signin">
          <Link href={`/login?next=/forum/${thread.id}`}>Sign in</Link> to reply.
        </p>
      )}
      {error ? <p className="forum-error">{error}</p> : null}
    </div>
  );
}
