"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ChatAccess, ChatMessage } from "@/lib/live-chat";

const NAME_KEY = "neon_chat_name";

// NEON Live chat. Messages arrive with the player's feed poll; this panel
// only shows them and posts new ones. Everyone reads; subscribers post.
export default function LiveChat({
  messages,
  access,
  onPosted,
}: {
  messages: ChatMessage[];
  access: ChatAccess;
  onPosted: (m: ChatMessage) => void;
}) {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const pinned = useRef(true); // stay at the bottom unless the reader scrolled up

  useEffect(() => {
    try {
      setName(localStorage.getItem(NAME_KEY) ?? "");
    } catch {
      /* private mode */
    }
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (list && pinned.current) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  function onScroll() {
    const list = listRef.current;
    if (list) pinned.current = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/live/channel/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, body }),
      });
      const json = (await res.json()) as { message?: ChatMessage; error?: string };
      if (!res.ok || !json.message) throw new Error(json.error ?? "Couldn't send. Try again.");
      try {
        localStorage.setItem(NAME_KEY, name.trim());
      } catch {
        /* private mode */
      }
      pinned.current = true;
      onPosted(json.message);
      setBody("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="live-chat" aria-label="NEON Live chat">
      <h2 className="live-chat-title">Chat</h2>
      <ol className="live-chat-list" ref={listRef} onScroll={onScroll} aria-live="polite">
        {messages.length === 0 ? <li className="live-chat-empty">No messages yet.</li> : null}
        {messages.map((m) => (
          <li key={m.id} className="live-chat-msg">
            <span className="live-chat-name">{m.name}</span>
            {m.on_air ? <span className="live-chat-onair">On air</span> : null}
            <span className="live-chat-body">{m.body}</span>
          </li>
        ))}
      </ol>
      {access === "post" ? (
        <form className="live-chat-form" onSubmit={send}>
          <input
            aria-label="Your name in chat"
            className="live-chat-name-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            maxLength={30}
            required
          />
          <input
            aria-label="Message"
            className="live-chat-input"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Say something to the show…"
            maxLength={280}
          />
          <button className="btn" type="submit" disabled={busy || !body.trim()}>
            {busy ? "Sending…" : "Send"}
          </button>
          <p className="live-chat-hint">The hosts may read your message on air in a minute or two.</p>
          {error ? <p role="alert" className="live-chat-error">{error}</p> : null}
        </form>
      ) : access === "subscribe" ? (
        <p className="live-chat-gate">Chatting is for subscribers. Free accounts can read along.</p>
      ) : (
        <p className="live-chat-gate">
          <Link href={`/login?next=${encodeURIComponent("/live")}`}>Sign in</Link> to chat. Subscribers can post.
        </p>
      )}
    </section>
  );
}
