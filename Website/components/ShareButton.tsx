"use client";

// Share a show or episode page. Phones get the native share sheet; elsewhere
// the link is copied. Pass `shareUrl` for a custom path (e.g. /episodes/[id]),
// or `rssToken` to share the show's public listen page.
import { useState } from "react";

export default function ShareButton({
  rssToken,
  shareUrl,
  title,
}: {
  rssToken?: string;
  shareUrl?: string;
  title: string;
}) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = shareUrl
      ? `${window.location.origin}${shareUrl}`
      : `${window.location.origin}/listen/${encodeURIComponent(rssToken!)}`;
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
