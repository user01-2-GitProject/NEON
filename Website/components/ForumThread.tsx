"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CATEGORIES, categoryLabel, type ForumReply, type ForumThread as Thread } from "@/lib/forum";
import { shortDate } from "@/lib/format-date";
import ForumBody from "@/components/ForumBody";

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

// One thread with its replies. Signed-in users reply and report; authors edit
// or delete their own posts; owners and staff can pin, hide and remove anything.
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
  const [notice, setNotice] = useState<string | null>(null);
  const [reported, setReported] = useState<Set<string>>(new Set());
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
    setNotice(null);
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

  async function report(targetType: "thread" | "reply", targetId: string) {
    await run(
      () => call("/api/forum/reports", "POST", { target_type: targetType, target_id: targetId }),
      () => {
        setReported((prev) => new Set(prev).add(`${targetType}:${targetId}`));
        setNotice("Thanks. An owner will check it.");
      },
    );
  }

  const isMine = (userId: string) => viewerId !== null && userId === viewerId;
  const wasReported = (targetType: "thread" | "reply", id: string, flagged: boolean) =>
    reported.has(`${targetType}:${id}`) || flagged;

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
              {isOwner && thread.reported ? <span className="forum-tag">Reported</span> : null}
              <span className="genre-tag">{categoryLabel(thread.category)}</span>
              <span>
                {thread.author} · {shortDate(thread.created_at)}
              </span>
              {thread.edited_at ? <span>· edited {shortDate(thread.edited_at)}</span> : null}
              <span>· Last activity {shortDate(thread.last_activity_at ?? thread.updated_at ?? thread.created_at)}</span>
            </p>
            <h1 className="forum-title">{thread.title}</h1>
            <ForumBody text={thread.body} />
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
              {viewerId && !isMine(thread.user_id) && !wasReported("thread", thread.id, false) ? (
                <button type="button" disabled={busy} onClick={() => void report("thread", thread.id)}>
                  Report
                </button>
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
            {r.edited_at ? <span>· edited {shortDate(r.edited_at)}</span> : null}
            {isOwner && r.reported ? <span className="forum-tag">Reported</span> : null}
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
              <ForumBody text={r.body} />
              {isMine(r.user_id) || isOwner || (viewerId && !isMine(r.user_id) && !r.hidden) ? (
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
                  {viewerId && !isMine(r.user_id) && !r.hidden && !wasReported("reply", r.id, false) ? (
                    <button type="button" disabled={busy} onClick={() => void report("reply", r.id)}>
                      Report
                    </button>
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
          <textarea id="forum-reply" value={replyBody} onChange={(e) => setReplyBody(e.target.value)} maxLength={5000} placeholder="Write a reply. **Bold** and links are allowed." required />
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
      {notice ? <p className="forum-notice">{notice}</p> : null}
    </div>
  );
}
