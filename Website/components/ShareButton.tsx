"use client";

// Share a show's public listen page (plays for anyone, no account needed).
// Phones get the native share sheet; elsewhere the link is copied.
import { useState } from "react";

export default function ShareButton({ rssToken, title }: { rssToken: string; title: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = `${window.location.origin}/listen/${encodeURIComponent(rssToken)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, text: `${title} on NEON`, url });
      } catch {
        // Closed the share sheet: nothing to do.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  return (
    <button type="button" className="share-button" onClick={share} aria-label={`Share ${title}`}>
      {copied ? "Link copied" : "Share"}
    </button>
  );
}
