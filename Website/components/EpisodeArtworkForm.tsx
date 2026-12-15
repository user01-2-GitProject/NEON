"use client";

// One episode's picture: upload a square JPG or PNG (same rules as a show
// cover, checked on the server), or go back to the show's cover.
import Image from "next/image";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import CoverCropper from "@/components/CoverCropper";

export default function EpisodeArtworkForm({
  episodeId,
  imageUrl,
  showCoverUrl,
}: {
  episodeId: string;
  imageUrl: string | null;
  showCoverUrl: string;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const [current, setCurrent] = useState<string | null>(imageUrl);

  async function send(method: "POST" | "DELETE", file?: File) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      let body: FormData | undefined;
      if (file) {
        body = new FormData();
        body.append("file", file);
      }
      const res = await fetch(`/api/episodes/${episodeId}/artwork`, { method, body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "That didn't work. Try again.");
      setCurrent(data.image_url ?? null);
      setDone(method === "POST" ? "Episode art saved. Apps and the feed show it now." : "This episode uses the show's cover again.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="panel" style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
      <Image src={current ?? showCoverUrl} alt="" width={120} height={120} unoptimized style={{ borderRadius: 10 }} />
      <div style={{ flex: 1, minWidth: 220 }}>
        <h3 style={{ marginTop: 0 }}>Episode art</h3>
        <p className="muted">
          {current ? "This episode has its own picture." : "This episode uses the show's cover."} Pick any picture
          and fit it in the box. We size it for Apple.
        </p>
        <input
          ref={input}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          aria-label="Episode art file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setPicked(f);
            e.target.value = "";
          }}
        />
        <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Saving…" : current ? "Upload different art" : "Add episode art"}
        </button>{" "}
        {current ? (
          <button type="button" className="btn secondary" disabled={busy} onClick={() => void send("DELETE")}>
            Use the show&apos;s cover
          </button>
        ) : null}
        {picked ? (
          <CoverCropper
            file={picked}
            onCancel={() => setPicked(null)}
            onDone={(jpeg) => {
              setPicked(null);
              void send("POST", jpeg);
            }}
          />
        ) : null}
        {error ? <p className="error">{error}</p> : null}
        {done ? <p className="muted">{done}</p> : null}
      </div>
    </div>
  );
}
