"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IDEA_MAX, IDEA_START, saveIdea } from "@/lib/show-idea";

/** Create a show, on a genre page. The box opens in the middle of the screen. */
export default function DeskPrompt({ idea }: { idea: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  // A press that starts in the box, like selecting text, can end outside it.
  const pressedOutside = useRef(false);

  // A phone's keyboard covers the page without making it any shorter, so the
  // box keeps to the part that can still be seen.
  useEffect(() => {
    const seen = window.visualViewport;
    const box = dialog.current;
    if (!open || !seen || !box) return;
    const fit = () => {
      if (seen.scale > 1.01) return; // zoomed in by hand: leave the box still
      box.style.setProperty("--seen-top", `${seen.offsetTop}px`);
      box.style.setProperty("--seen-height", `${seen.height}px`);
    };
    fit();
    seen.addEventListener("resize", fit);
    seen.addEventListener("scroll", fit);
    return () => {
      seen.removeEventListener("resize", fit);
      seen.removeEventListener("scroll", fit);
    };
  }, [open]);

  return (
    <div className="desk-prompt">
      <button type="button" className="desk-prompt-open" aria-haspopup="dialog" onClick={() => { dialog.current?.showModal(); setOpen(true); }}>Create a show</button>
      <dialog
        ref={dialog}
        className="desk-prompt-box"
        aria-labelledby="desk-prompt-title"
        onClose={() => setOpen(false)}
        onPointerDown={(event) => { pressedOutside.current = event.target === dialog.current; }}
        onClick={(event) => { if (pressedOutside.current && event.target === dialog.current) dialog.current?.close(); }}
      >
        <form onSubmit={(event) => {
          event.preventDefault();
          const topic = String(new FormData(event.currentTarget).get("topic") ?? "").trim();
          if (!topic) return;
          saveIdea(topic);
          router.push(IDEA_START);
        }}>
          <div className="desk-prompt-head">
            <h2 id="desk-prompt-title">Create a show</h2>
            <button type="button" className="desk-prompt-close" onClick={() => dialog.current?.close()}>Close</button>
          </div>
          <label>
            Start with this idea or write your own
            <textarea name="topic" defaultValue={idea} required maxLength={IDEA_MAX} rows={4} />
          </label>
          <button className="btn" type="submit">Continue →</button>
        </form>
      </dialog>
    </div>
  );
}
