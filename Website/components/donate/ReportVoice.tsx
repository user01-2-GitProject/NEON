"use client";
import { useState } from "react";
import { Oops, send } from "@/components/donate/bits";
import { REPORT_REASONS } from "@/lib/voice-donation-words";

/** Anyone who hears a donated voice can say that something is wrong with it. */
export default function ReportVoice({ id, episode, label = "Report this voice", link }: { id: string; episode?: string; label?: string; link?: boolean }) {
  const [state, setState] = useState<"" | "open" | "sending" | "sent">("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (state === "sent") return <p className="vd-ok" role="status">Thank you. A person at NEON will look at it.</p>;
  if (!state) return <button type="button" className={link ? "vd-link" : "secondary"} onClick={() => setState("open")}>{label}</button>;
  return (
    <form
      className="vd-report"
      onSubmit={(e) => {
        e.preventDefault();
        setState("sending");
        setError(null);
        send({ action: "report", id, reason, note, episode_id: episode }).then(() => setState("sent"), (err: Error) => { setError(err.message); setState("open"); });
      }}
    >
      <fieldset className="vd-field">
        <legend><b>What&apos;s wrong?</b></legend>
        {REPORT_REASONS.map((r) => (
          <label key={r.id} className="vd-tick"><input type="radio" name={`why-${id}`} checked={reason === r.id} onChange={() => setReason(r.id)} /><span>{r.label}</span></label>
        ))}
      </fieldset>
      <label htmlFor={`note-${id}`}>Anything we should know? <span className="muted">You can leave this empty.</span></label>
      <input id={`note-${id}`} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      <Oops>{error}</Oops>
      <div className="vd-row"><button type="submit" disabled={!reason || state === "sending"}>Send</button><button type="button" className="secondary" onClick={() => setState("")}>Cancel</button></div>
    </form>
  );
}
