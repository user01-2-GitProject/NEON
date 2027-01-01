"use client";

// Owners only: put videos made somewhere else in the clips row. Several at once.
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { readVideo } from "@/lib/read-video";

/** "01-booked-and-cooked.mp4" becomes "Booked and cooked". */
const titleFrom = (name: string) => {
  const words = name.replace(/\.[^.]+$/, "").replace(/^\d+[-_ .]+/, "").replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export default function ClipUpload() {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ file: File; title: string }[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload() {
    setBusy(true);
    let left = picked;
    // The newest shows first, so the last one goes up first and they end up in the order picked.
    for (const { file, title } of [...picked].reverse()) {
      setMessage(`Putting up "${title}"…`);
      try {
        const res = await fetch(`/api/clips?title=${encodeURIComponent(title)}`, { method: "POST", headers: { "Content-Type": "video/mp4" }, body: file });
        const answer = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
        if (!res.ok || !answer.id) throw new Error(answer.error ?? "Try again in a minute.");
        const { poster } = await readVideo(file, 0.5);
        // Without its still the clip shows a moment of the video instead, so this may fail.
        if (poster) await fetch(`/api/clips/${answer.id}`, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: poster }).catch(() => {});
        left = left.filter((one) => one.file !== file);
        setPicked(left);
      } catch (error) {
        setMessage(`"${title}" didn't go up. ${error instanceof Error ? error.message : ""}`);
        setBusy(false);
        router.refresh();
        return;
      }
    }
    setMessage("They're on the page.");
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="clip-upload">
      <input ref={picker} type="file" accept="video/mp4,.mp4" multiple hidden onChange={(e) => {
        setPicked([...(e.target.files ?? [])].map((file) => ({ file, title: titleFrom(file.name) })));
        setMessage(null);
        e.target.value = "";
      }} />
      <button type="button" className="secondary" disabled={busy} onClick={() => picker.current?.click()}>Add videos</button>
      {picked.map((one, n) => (
        <label key={`${one.file.name}-${n}`}>{one.file.name}
          <input value={one.title} maxLength={100} disabled={busy} onChange={(e) => setPicked(picked.map((p, i) => (i === n ? { ...p, title: e.target.value } : p)))} />
        </label>
      ))}
      {picked.length ? <button type="button" disabled={busy || picked.some((p) => !p.title.trim())} onClick={() => void upload()}>{busy ? "Putting them up…" : "Put on the home page"}</button> : null}
      {message ? <p role="status">{message}</p> : null}
    </div>
  );
}
