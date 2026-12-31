"use client";

// The show's cover, for owners: upload your own picture (fitted to Apple's
// rules on the server), or go back to the free cover made
// from the show's name.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export default function ShowArtworkForm({ showId, initialImageUrl = null, episode = false, picture, onHold, brief = false }: {
  episode?: boolean;
  showId?: string;
  initialImageUrl?: string | null;
  /** Where the page around it says the rest (components/CoverArt.tsx). */
  brief?: boolean;
  /** Shows the picture in use beside the button. */
  picture?: string;
  /** For a show that isn't made yet: hands the picture over instead of sending it. */
  onHold?: (file: File | null) => void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  useEffect(() => () => { if (held) URL.revokeObjectURL(held); }, [held]);
  const hold = (file: File | null) => {
    setHeld(file ? URL.createObjectURL(file) : null);
    onHold?.(file);
    if (input.current) input.current.value = "";
  };
  const uploaded = !!initialImageUrl && initialImageUrl.startsWith(`/art/${showId}?${episode ? "episode" : "u"}=`);


  async function send(method: "POST" | "DELETE", file?: File) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      let body: FormData | string | undefined;
      const headers: Record<string, string> = {};
      if (file) {
        body = new FormData();
        body.append("file", file);
      }
      const res = await fetch(`/api/shows/${showId}/artwork${episode ? "?episode=1" : ""}`, { method, body, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "That didn't work. Try again.");
      setDone(
        episode ? (method === "POST" ? "Default episode cover saved." : "Episodes without their own cover now use the show cover.") :
        method === "POST" ? "New cover saved. It's in your feed now." : "Back to the starter cover.",
      );
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const show = held ?? (picture || (episode && uploaded ? initialImageUrl : null));
  return (
    <div style={{ marginTop: 12 }}>
      {show && <img src={show} width={96} height={96} style={{ objectFit: "cover" }} alt={episode ? "Episode cover" : "Show cover"} />}
      <p className="muted">
        {brief ? (episode ? "Without one, episodes use the show cover." : "Without one, NEON makes a cover from the show's name.") : episode ? "Episodes without their own picture use this cover, or the show cover if left blank." : uploaded ? "This show uses the cover you uploaded." : "This is a starter cover made from the show's name, to get you going."}
        {brief ? null : " Any JPG or PNG works. We crop and size it to fit Apple's rules for you."}
      </p>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && onHold) hold(f);
          else if (f) void send("POST", f);
        }}
      />
      <button type="button" className="btn secondary" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Saving…" : episode ? "Upload episode cover" : uploaded || held ? "Upload a different cover" : onHold || picture ? "Upload show cover" : "Upload my own cover"}
      </button>{" "}
      {held ? <button type="button" className="btn secondary" onClick={() => hold(null)}>Take it off</button> : null}
      {uploaded ? (
        <button type="button" className="btn secondary" disabled={busy} onClick={() => void send("DELETE")}>
          {episode ? "Use show cover for episodes" : "Go back to the starter cover"}
        </button>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
      {done ? <p className="muted">{done}</p> : null}
    </div>
  );
}
