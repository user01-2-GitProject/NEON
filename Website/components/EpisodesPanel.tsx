"use client";
import { CorrectionFlag } from "@/components/CorrectionFlag";
import { parseCorrections } from "@/lib/corrections";

import Link from "next/link";
import { publicAudioPath } from "@/lib/catalog";
import { episodeArtwork } from "@/lib/episode-art";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import EpisodeAudio from "@/components/EpisodeAudio";
import OfficialBadge from "@/components/OfficialBadge";
import type { Episode, Run } from "@/lib/types";
import type { ScriptQa, ScriptQaKind } from "@/lib/script-qa";
import { makeEpisodeAudio, readJson } from "./generation-client";

const QA_LABELS: Record<ScriptQaKind, string> = {
  swear: "Swear",
  number: "Number",
  acronym: "Acronym",
  "long-line": "Long line",
  "self-name": "Host name",
};

// The most recent QA pass for an episode, even if its run has scrolled out of
// the run-history list (page.tsx fetches these separately).
function qaForEpisode(
  episodeId: string,
  qaRuns: Pick<Run, "episode_id" | "script_qa">[],
): ScriptQa | null {
  for (const run of qaRuns) {
    if (run.episode_id !== episodeId) continue;
    const qa = run.script_qa;
    if (qa && Array.isArray(qa.notes)) return qa.notes.length || qa.corrected?.length ? qa : null;
  }
  return null;
}

function QaNotes({ qa, episodeId, hasAudio, request }: { qa: ScriptQa; episodeId: string; hasAudio: boolean; request: Run["fix_request"] }) {
  return (
    <details className="qa-notes">
      <summary className="tag qa" aria-label={`Show ${qa.notes.length} script QA notes`}>
        {qa.notes.length} QA note{qa.notes.length === 1 ? "" : "s"}
      </summary>
      <ul>
        {qa.notes.map((note, i) => (
          <li key={`${note.kind}-${i}`}>
            <strong>{QA_LABELS[note.kind] || "Note"}:</strong> {String(note.message ?? "")}
            {typeof note.excerpt === "string" && note.excerpt ? (
              <span className="muted"> — “{note.excerpt}”</span>
            ) : null}
          </li>
        ))}
      </ul>
      {qa.corrected?.length ? <CorrectedList changes={qa.corrected} /> : null}
      <ApplyNotesButton episodeId={episodeId} hasAudio={hasAudio} notes="qa" label="Fix these issues" show={qa.notes.length > 0} request={request} />
    </details>
  );
}

function CorrectedList({ changes }: { changes: { find: string; replace: string }[] }) {
  return (
    <div style={{ margin: "0 0 6px" }}>
      <strong>Corrected:</strong>
      <ul style={{ margin: "4px 0", paddingLeft: 18 }}>
        {changes.map((c, i) => (
          <li key={i}>“{c.find}” {c.replace ? <>now reads “{c.replace}”</> : "was removed"}</li>
        ))}
      </ul>
    </div>
  );
}

// Fact-check data lives in runs.fact_check. The shapes below are deliberately
// structural: they survive the JSON round trip and keep this panel independent
// of the server-side council library.
const PERSONA_LABELS: Record<string, string> = {
  quickdraw: "Quickdraw",
  scholar: "Scholar",
  lead: "Lead",
  free_models: "Free models",
};
const FACT_CHECK_LABELS: Record<string, string> = {
  wrong: "Wrong",
  unsupported: "Unsupported",
  outdated: "Outdated",
  "missing-context": "Missing context",
};

interface FactCheckNoteView {
  kind: string;
  message: string;
  excerpt?: string;
  /** How many of the three automatic checkers flagged this note. */
  agreed?: number;
}
interface CouncilFlagView extends FactCheckNoteView {
  persona: string;
}
interface CouncilDismissalView {
  flag: CouncilFlagView;
  reason: string;
  flagger_agrees?: boolean;
  source?: string;
}
interface GradeView {
  score: string;
  auto_score?: string;
  owner_override?: boolean;
  tags?: string[];
  error_types?: string[];
  caught_by?: Record<string, number>;
  notes?: string;
}
interface AddedSourceView {
  url: string;
  by?: string;
  accepted?: boolean;
}
interface FactCheckView {
  notes?: FactCheckNoteView[];
  model?: string | null;
  checked_at?: string;
  skipped?: "no-briefing" | "no-key" | "failed";
  agent_notes?: CouncilFlagView[];
  verdict?: "pass" | "fail" | null;
  council?: { verdict?: "pass" | "fail"; decided_at?: string } | null;
  grade?: GradeView | null;
  dismissed?: CouncilDismissalView[];
  added_sources?: AddedSourceView[];
  corrected?: { find: string; replace: string }[];
  decider?: { decision: "publish" | "council" | "hold"; reason: string; facts?: number; publish?: number } | null;
}
export type FactCheckRunView = Pick<Run, "episode_id" | "script_qa" | "fix_request"> & {
  fact_check?: FactCheckView | null;
  /** Present on the server query; stripped before the props cross to the client. */
  briefing_snapshot?: string | null;
};

function personaLabel(key: string | undefined): string {
  return (key && PERSONA_LABELS[key]) || key || "Checker";
}

function factCheckHasInfo(fc: FactCheckView | null): boolean {
  if (!fc) return false;
  return Boolean(
    fc.notes?.length ||
      fc.agent_notes?.length ||
      fc.dismissed?.length ||
      fc.added_sources?.length ||
      fc.verdict ||
      fc.council ||
      fc.grade ||
      fc.model ||
      fc.checked_at,
  );
}

// The most recent fact check for an episode, even if its run has scrolled out
// of the run-history list (page.tsx fetches these separately).
function factCheckForEpisode(episodeId: string, runs: FactCheckRunView[]): FactCheckView | null {
  for (const run of runs) {
    if (run.episode_id !== episodeId) continue;
    if (factCheckHasInfo(run.fact_check ?? null)) return run.fact_check ?? null;
  }
  return null;
}

function FactCheckNotes({
  factCheck,
  councilEnabled,
  episodeId,
  hasAudio,
  pendingCorrection,
  request,
}: {
  factCheck: FactCheckView | null;
  pendingCorrection?: boolean;
  councilEnabled: boolean;
  episodeId: string;
  hasAudio: boolean;
  request: Run["fix_request"];
}) {
  const router = useRouter();
  const [score, setScore] = useState(factCheck?.grade?.score ?? "A");
  const [gradeNotes, setGradeNotes] = useState("");
  const [gradeError, setGradeError] = useState("");
  const verdict = factCheck?.verdict ?? factCheck?.council?.verdict ?? null;
  const badge = verdict
    ? verdict === "pass"
      ? "Pass"
      : "Fail"
    : factCheck?.decider?.decision === "hold"
      ? "Held"
      : councilEnabled
      ? "Awaiting council"
      : "Pending";
  const notes = factCheck?.notes ?? [];
  const flags = factCheck?.agent_notes ?? [];
  const dismissed = factCheck?.dismissed ?? [];
  const addedSources = factCheck?.added_sources ?? [];
  const grade = factCheck?.grade;
  const headingStyle = { color: "var(--warn)" };
  const listStyle = { margin: "4px 0 0", paddingLeft: 18 };

  return (
    <details className="qa-notes fact-check-notes">
      <summary className="tag qa" aria-label="Show fact-check notes">
        Fact-check notes
      </summary>
      <div style={{ marginTop: 8, fontSize: 13, maxWidth: 640 }}>
        <p style={{ margin: "0 0 6px" }}>
          <strong style={headingStyle}>Council verdict:</strong>{" "}
          <span className="tag qa" style={{ marginLeft: 0 }}>{badge}</span>
        </p>
        {factCheck?.checked_at || factCheck?.model ? (
          <p className="muted" style={{ margin: "0 0 6px" }}>
            Automatic check
            {factCheck.checked_at ? ` on ${new Date(factCheck.checked_at).toLocaleString()}` : ""}
            {factCheck.model ? ` by ${factCheck.model}` : ""}
          </p>
        ) : null}
        {factCheck?.skipped ? (
          <p style={{ margin: "0 0 6px" }}>
            <strong>Not checked:</strong>{" "}
            {factCheck.skipped === "no-briefing"
              ? "there were no sources to check the script against."
              : factCheck.skipped === "no-key"
                ? "add an OpenRouter key in Settings."
                : "the checking models didn't answer."}
          </p>
        ) : null}
        {factCheck?.decider ? (
          <p style={{ margin: "0 0 6px" }}>
            <strong>Quick check:</strong> {factCheck.decider.reason}
            {factCheck.decider.facts != null && factCheck.decider.publish != null
              ? ` Facts ${Math.round(factCheck.decider.facts * 100)}% sure, ready to air ${Math.round(factCheck.decider.publish * 100)}%.`
              : ""}
            {factCheck.decider.decision === "hold" ? " It stays a draft. Run the fact check below for a full review." : ""}
          </p>
        ) : null}
        {factCheck?.corrected?.length ? <CorrectedList changes={factCheck.corrected} /> : null}
        {factCheck?.council?.decided_at ? (
          <p className="muted" style={{ margin: "0 0 6px" }}>
            Council decided {new Date(factCheck.council.decided_at).toLocaleString()}
          </p>
        ) : null}
        {grade ? (
          <>
            <p style={{ margin: "0 0 6px" }}>
              <strong style={headingStyle}>Grade {grade.score}</strong>
              {grade.owner_override ? <span className="muted"> (owner override; automatic {grade.auto_score})</span> : null}
              {grade.tags?.map((tag) => (
                <span className="tag qa" key={tag} style={{ marginLeft: 6 }}>{tag}</span>
              ))}
            </p>
            {grade.error_types?.length ? (
              <p style={{ margin: "0 0 6px" }}>
                <strong>Error types:</strong> {grade.error_types.join(", ")}
              </p>
            ) : null}
            {grade.caught_by ? (
              <p style={{ margin: "0 0 6px" }}>
                <strong>Caught by:</strong>{" "}
                {Object.entries(grade.caught_by)
                  .map(([who, count]) => `${personaLabel(who)} ${count}`)
                  .join(" · ")}
              </p>
            ) : null}
            <form onSubmit={async (event) => {
              event.preventDefault();
              setGradeError("");
              const response = await fetch(`/api/episodes/${episodeId}/fact-check`, {
                method: "PATCH", headers: { "content-type": "application/json" },
                body: JSON.stringify({ score, notes: gradeNotes }),
              });
              if (!response.ok) { setGradeError("Could not save grade. Try again."); return; }
              setGradeNotes("");
              router.refresh();
            }} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <label>Override grade <select value={score} onChange={(event) => setScore(event.target.value)}>{["A", "B", "C", "D", "F"].map((value) => <option key={value}>{value}</option>)}</select></label>
              <input aria-label="Owner grade notes" value={gradeNotes} onChange={(event) => setGradeNotes(event.target.value)} maxLength={1000} placeholder="Reason for override" required />
              <button className="btn secondary" type="submit">Save grade</button>
              {gradeError ? <span role="alert">{gradeError}</span> : null}
            </form>
          </>
        ) : null}
        {notes.length ? (
          <>
            <p style={{ margin: "6px 0 0" }}>
              <strong style={headingStyle}>Automatic check notes:</strong>
            </p>
            <ul style={listStyle}>
              {notes.map((note, i) => (
                <li key={`${note.kind}-${i}`}>
                  <strong>{FACT_CHECK_LABELS[note.kind] || "Note"}:</strong> {note.message}
                  {typeof note.excerpt === "string" && note.excerpt ? (
                    <span className="muted"> — “{note.excerpt}”</span>
                  ) : null}
                  {typeof note.agreed === "number" && note.agreed > 0 ? (
                    <span className="muted"> — {note.agreed} of 3 models agreed</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="muted" style={{ margin: "6px 0 0" }}>No automatic check notes.</p>
        )}
        {flags.length ? (
          <>
            <p style={{ margin: "6px 0 0" }}>
              <strong style={headingStyle}>Council flags:</strong>
            </p>
            <ul style={listStyle}>
              {flags.map((flag, i) => (
                <li key={`${flag.persona}-${i}`}>
                  <span className="tag qa" style={{ marginRight: 6 }}>{personaLabel(flag.persona)}</span>
                  <strong>{FACT_CHECK_LABELS[flag.kind] || "Note"}:</strong> {flag.message}
                  {typeof flag.excerpt === "string" && flag.excerpt ? (
                    <span className="muted"> — “{flag.excerpt}”</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {dismissed.length ? (
          <>
            <p style={{ margin: "6px 0 0" }}>
              <strong style={headingStyle}>Dismissed flags:</strong>
            </p>
            <ul style={listStyle}>
              {dismissed.map((item, i) => (
                <li key={`${item.flag.persona}-${i}`}>
                  <span className="tag qa" style={{ marginRight: 6 }}>
                    {personaLabel(item.flag.persona)}
                  </span>
                  <strong>{FACT_CHECK_LABELS[item.flag.kind] || "Note"}:</strong>{" "}
                  {item.flag.message} — <strong>Lead said:</strong> {item.reason}
                  {item.source ? (
                    <>
                      {" "}· <a href={item.source} target="_blank" rel="noopener noreferrer">Source</a>
                    </>
                  ) : null}
                  {item.flagger_agrees === false ? (
                    <span className="muted"> · The flagger still disagrees</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {addedSources.length ? (
          <>
            <p style={{ margin: "6px 0 0" }}>
              <strong style={headingStyle}>Added sources:</strong>
            </p>
            <ul style={listStyle}>
              {addedSources.map((source, i) => (
                <li key={`${source.url}-${i}`}>
                  {source.url} — by {personaLabel(source.by)}
                  {typeof source.accepted === "boolean"
                    ? source.accepted
                      ? " · accepted by Lead"
                      : " · not accepted by Lead"
                    : ""}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {grade?.notes ? (
          <p style={{ margin: "6px 0 0" }}>
            <strong style={headingStyle}>Lead notes:</strong> {grade.notes}
          </p>
        ) : null}
        <ApplyNotesButton episodeId={episodeId} hasAudio={hasAudio} notes="fact-check" label="Make these changes" show={notes.length + flags.length > 0} request={request} />
        {pendingCorrection ? <p className="muted" role="status">The existing recording stays live until the corrected script earns a fresh A.</p> : null}
        {(councilEnabled || pendingCorrection) ? <RunCrewButton episodeId={episodeId} rerun={!!verdict} /> : null}
      </div>
    </details>
  );
}

// Has the notes above applied to the script (api/episodes/[id]/fact-check/fix).
// Rockefeller is asked first, for free. Paid AI takes a separate, two-tap press.
function ApplyNotesButton({ episodeId, hasAudio, notes, label, show, request }: {
  episodeId: string;
  hasAudio: boolean;
  notes: "fact-check" | "qa";
  label: string;
  /** False once no notes are left; the result message stays. */
  show: boolean;
  request: Run["fix_request"];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"ask" | "paid" | null>(null);
  const [armed, setArmed] = useState<"ask" | "paid" | null>(null);
  const [message, setMessage] = useState("");
  const asked = request?.notes === notes;
  async function press(how: "ask" | "paid") {
    // Paying, or dropping audio that won't match the new script, takes two taps.
    if ((how === "paid" || hasAudio) && armed !== how) {
      setArmed(how);
      return;
    }
    setBusy(how);
    setMessage("");
    try {
      const res = await fetch(`/api/episodes/${episodeId}/fact-check/fix`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes, paid: how === "paid" }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; changes?: unknown[]; recording?: boolean; waitingForReview?: boolean };
      if (!res.ok) setMessage(data.error || "That didn't work. Try again.");
      else {
        if (how === "paid") {
          const count = data.changes?.length ?? 0;
          setMessage(`Changed ${count} ${count === 1 ? "place" : "places"}, listed above. ${data.waitingForReview ? "Original audio stays live. Run the fact check crew again; an A starts replacement audio." : data.recording ? "Recording the new audio now." : "Read it over, then make the audio."}`);
        }
        router.refresh();
      }
    } catch {
      setMessage("That didn't work. Try again.");
    } finally {
      setBusy(null);
      setArmed(null);
    }
  }
  return (
    <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      {show && !asked ? (
        <button type="button" className="btn" onClick={() => press("ask")} disabled={!!busy} aria-busy={busy === "ask"}>
          {busy === "ask" ? "Asking Rockefeller…" : armed === "ask" ? (notes === "fact-check" ? "Tap again: keep audio until a fresh A" : "Tap again: the audio will be replaced") : label}
        </button>
      ) : null}
      {show && asked ? (
        <>
          <span className="muted" role="status">Rockefeller has been asked. No charge. The changes show up here when they&apos;re done.</span>
          <button type="button" className="btn secondary" onClick={() => press("paid")} disabled={!!busy} aria-busy={busy === "paid"}>
            {busy === "paid" ? "Making the changes…" : armed === "paid" ? `Tap again to pay for AI${hasAudio ? " and replace the audio" : ""}` : "Don't wait, use paid AI"}
          </button>
        </>
      ) : null}
      {message ? <span className="muted" role="status">{message}</span> : null}
    </div>
  );
}

// The built-in fact check crew runs on its own during generation; this button
// runs it again (or for the first time) on demand.
function RunCrewButton({ episodeId, rerun }: { episodeId: string; rerun: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run() {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(`/api/episodes/${episodeId}/fact-check/run`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string; published?: boolean; making_audio?: boolean; fact_check?: { council?: { verdict?: string } } };
      if (!res.ok) setMessage(data.error || "The fact check crew couldn't finish. Try again.");
      else {
        setMessage(data.published ? "Passed and published." : data.making_audio ? "Passed. Making the audio now." : data.fact_check?.council?.verdict === "pass" ? "Passed." : "Done. See the flags above.");
        router.refresh();
      }
    } catch {
      setMessage("The fact check crew couldn't finish. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      <button type="button" className="btn" onClick={run} disabled={busy} aria-busy={busy}>
        {busy ? "Checking…" : rerun ? "Run fact check crew again" : "Run fact check crew"}
      </button>
      {message ? <span className="muted" role="status">{message}</span> : null}
    </div>
  );
}

// Owner opt-in: auto-mode episodes stay drafts until the fact-check council passes them.
function CouncilToggle({ showId, initialEnabled, initialStrict }: { showId: string; initialEnabled: boolean; initialStrict: boolean }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [strict, setStrict] = useState(initialStrict);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(change: { fact_check_council?: boolean; fact_check_strict?: boolean }) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/shows/${showId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(change),
      });
      if (!res.ok) throw new Error();
      if (change.fact_check_council !== undefined) setEnabled(change.fact_check_council);
      if (change.fact_check_strict !== undefined) setStrict(change.fact_check_strict);
      router.refresh();
    } catch {
      setError("Couldn't save the fact-check council setting. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <p className="muted" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(event) => save({ fact_check_council: event.target.checked })}
        />{" "}
        Hold new episodes as drafts until the fact-check council passes them
      </label>
      {enabled ? (
        <label>
          Crew mode{" "}
          <select value={strict ? "strict" : "lite"} disabled={busy} onChange={(event) => save({ fact_check_strict: event.target.value === "strict" })}>
            <option value="lite">Lite: fails on wrong facts or claims with no source</option>
            <option value="strict">Strict: fails on any flag a checker won&rsquo;t drop</option>
          </select>
        </label>
      ) : null}
      {error ? <span role="alert">{error}</span> : null}
    </p>
  );
}

// Clipboard fallback for owners who want to run a council persona themselves.
function CopyCouncilPromptButton({ label, prompt }: { label: string; prompt: string }) {
  const [copied, setCopied] = useState(false);

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button type="button" className="btn secondary" onClick={copyPrompt}>
      {copied ? "Copied" : label}
    </button>
  );
}

// When an episode made ahead comes out, in the viewer's own time.
function fmtSlot(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function fmtDuration(seconds: number | null): string {
  if (!seconds) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtSize(bytes: number | null): string {
  if (!bytes) return "—";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function UploadAudio({ episodeId }: { episodeId: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/episodes/${episodeId}/audio`, {
        method: "POST",
        body: form,
      });
      await readJson(res, "upload-episode-audio");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <span>
      <input
        ref={inputRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.wav"
        style={{ display: "none" }}
        onChange={onFile}
      />
      <button
        className="btn secondary"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? "Uploading…" : "Upload audio"}
      </button>
      {error ? <span className="error" role="alert" style={{ marginLeft: 8 }}>{error}</span> : null}
    </span>
  );
}

/** `held`: the script is already known not to have passed, so the first tap is
 * the override ("Make audio anyway") and there is no refusal to get past. */
function MakeAudioButton({ episodeId, runId, redo = false, held = false }: { episodeId: string; runId?: string; redo?: boolean; held?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(held && !redo);
  const [error, setError] = useState<string | null>(null);
  const watching = useRef(false);

  // The server makes the audio (lib/narrate-episode.ts), so this only watches
  // for it to finish. Closing the page doesn't stop it.
  async function watchServer() {
    if (watching.current) return;
    watching.current = true;
    setBusy(true);
    try {
      // Up to two hours: a long episode is recorded in many pieces.
      for (let i = 0; i < 1440; i++) {
        const res = await fetch(`/api/episodes/${episodeId}/narrate`, { cache: "no-store" });
        const state = (await readJson(res, "narrate-state")) as { state: string; error?: string };
        if (state.state === "failed") throw new Error(state.error || "The audio couldn't be made. Try again.");
        if (state.state === "idle") {
          router.refresh();
          return;
        }
        await new Promise((r) => setTimeout(r, 5000));
      }
      throw new Error("The audio is taking longer than expected. Check back in a few minutes.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      watching.current = false;
      setBusy(false);
    }
  }

  // A job started earlier (maybe from another page) is picked up on load.
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/episodes/${episodeId}/narrate`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((state: { state?: string } | null) => {
        if (!cancelled && state?.state === "running") void watchServer();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episodeId]);

  async function makeAudio() {
    // Redo replaces audio listeners may already have, so it takes two taps.
    if (redo && !armed) {
      setArmed(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // The second tap on a held script is the owner's own call, so it goes
      // straight to the server job. The episode still stays a draft.
      if (!redo && runId && !armed) {
        const { held: stopped } = await makeEpisodeAudio(episodeId, runId);
        if (stopped) {
          setError("This script hasn't passed its checks. Press Make audio anyway to have it read aloud as it is.");
          setBusy(false);
          setArmed(true);
          return;
        }
        router.refresh();
        setBusy(false);
        return;
      }
      const res = await fetch(`/api/episodes/${episodeId}/narrate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ redo }),
      });
      await readJson(res, "narrate-episode");
      setArmed(held && !redo);
      await watchServer();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
      setArmed(held && !redo);
    }
  }

  const label = busy
    ? "Making audio on the server… you can close this page"
    : redo
      ? armed
        ? "Tap again to replace the audio"
        : "Redo audio"
      : armed
        ? "Make audio anyway"
        : "Make audio";
  return (
    <span>
      <button className={redo && !armed ? "btn secondary" : "btn"} disabled={busy} onClick={makeAudio}>
        {label}
      </button>
      {error ? <span className="error" role="alert" style={{ marginLeft: 8 }}>{error}</span> : null}
    </span>
  );
}

export { MakeAudioButton };

function RegenerateButton({ episodeId }: { episodeId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function regenerate() {
    // This replaces the script and the mp3 at the same URL, so take two taps.
    if (!armed) {
      setArmed(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/episodes/${episodeId}/regenerate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      await readJson(res, "regenerate-episode");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }

  return (
    <span>
      <button
        className={armed ? "btn" : "btn secondary"}
        disabled={busy}
        onClick={regenerate}
        title="Use the show's current setup to write and voice this episode again"
      >
        {busy
          ? "Making a new version… (about a minute)"
          : armed
            ? "Tap again to replace this episode"
            : "Regenerate with the latest setup"}
      </button>
      {error ? <span className="error" role="alert" style={{ marginLeft: 8 }}>{error}</span> : null}
    </span>
  );
}

function PublishButton({ episode }: { episode: Episode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const publish = episode.status !== "published";

  async function updateStatus() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/episodes/${episode.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: publish ? "published" : "draft" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Update failed");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button className={publish ? "btn" : "btn secondary"} disabled={busy} onClick={updateStatus}>
        {busy ? "Updating…" : publish ? (episode.status === "scheduled" ? "Publish now" : "Publish") : "Unpublish"}
      </button>
      {error ? <span className="error" role="alert" style={{ marginLeft: 8 }}>{error}</span> : null}
    </span>
  );
}

// Owner-only twin of OfficialToggle on the show page, but for one episode.
function OfficialToggle({
  episodeId,
  initialOfficial,
  field = "is_official",
  onLabel = "Remove episode badge",
  offLabel = "Mark episode official",
}: {
  episodeId: string;
  initialOfficial: boolean;
  field?: "is_official" | "keep";
  onLabel?: string;
  offLabel?: string;
}) {
  const router = useRouter();
  const [official, setOfficial] = useState(initialOfficial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    const next = !official;
    try {
      const res = await fetch(`/api/episodes/${episodeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "That didn't save. Try again.");
      setOfficial(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button type="button" className="btn secondary" disabled={busy} onClick={toggle}>
        {busy ? "Saving…" : official ? onLabel : offLabel}
      </button>
      {error ? <span className="error" role="alert" style={{ marginLeft: 8 }}>{error}</span> : null}
    </span>
  );
}

export default function EpisodesPanel({
  initialEpisodes,
  runs,
  qaRuns = [],
  councilPrompts = {},
  councilEnabled = false,
  owner,
  manager = owner,
  guest = false,
  rssToken,
  currentShow = false,
  showTitle,
  showArt,
  defaultEpisodeArt,
}: {
  initialEpisodes: Episode[];
  runs: Run[];
  qaRuns?: FactCheckRunView[];
  /** Council prompts built on the server; empty for runs with no briefing. */
  councilPrompts?: Record<string, { quickdraw: string; scholar: string }>;
  councilEnabled?: boolean;
  owner: boolean;
  /** Owners and the person who made the show: they see drafts and runs. */
  manager?: boolean;
  /** Not signed in. Script files need an account, so guests get no download button. */
  guest?: boolean;
  rssToken: string;
  /** Episodes of an "about today" show are deleted 48 hours after airing unless kept. */
  currentShow?: boolean;
  showTitle: string;
  showArt: string;
  defaultEpisodeArt?: string | null;
}) {
  return (
    <div className="panel episodes-panel">
      <h2>Episodes</h2>
      {initialEpisodes.length === 0 ? (
        <p className="muted">No episodes yet.{manager ? " Generate one above." : ""}</p>
      ) : (
        initialEpisodes.map((ep) => {
          const art = episodeArtwork(ep) ?? defaultEpisodeArt ?? showArt;
          const cover = <img className="episode-row-art" src={art} alt="" width={96} height={96} loading="lazy" />;
          // Published audio plays for anyone through the show's feed token. The
          // bare path needs an account, so guests got a player that never
          // played. Drafts keep the bare path, which checks who is asking.
          const feedAudio = ep.status === "published" ? publicAudioPath(ep.audio_url, rssToken) : null;
          const audio = feedAudio ?? ep.audio_url;
          const join = audio?.includes("?") ? "&" : "?";
          const qa = owner ? qaForEpisode(ep.id, qaRuns) : null;
          const factCheck = owner ? factCheckForEpisode(ep.id, qaRuns) : null;
          const fixRequest = qaRuns.find((run) => run.episode_id === ep.id)?.fix_request ?? null;
          const showFactCheck = owner && (councilEnabled || factCheckHasInfo(factCheck));
          const prompts = owner ? councilPrompts[ep.id] : undefined;
          const failedCheck = owner && (factCheck?.council?.verdict ?? factCheck?.verdict) === "fail";
          const makeAudio = (redo = false) => <MakeAudioButton episodeId={ep.id} runId={runs.find((run) => run.episode_id === ep.id)?.id} redo={redo} held={failedCheck} />;
          const notes = (
            <>
              {qa ? <QaNotes qa={qa} episodeId={ep.id} hasAudio={!!ep.audio_url} request={fixRequest} /> : null}
              {showFactCheck ? (
                <FactCheckNotes factCheck={factCheck} councilEnabled={councilEnabled} episodeId={ep.id} hasAudio={!!ep.audio_url} pendingCorrection={!!ep.pending_correction} request={fixRequest} />
              ) : null}
            </>
          );
          const tools = (
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
            {guest ? null : (
              <a className="btn secondary" href={`/api/episodes/${ep.id}/script`}>
                Download script (.md)
              </a>
            )}
            {owner && ep.script ? (
              <Link href={`/episodes/${ep.id}/edit`} className="btn secondary">
                ✏️ Fix a sentence
              </Link>
            ) : null}
            {ep.audio_url ? (
              <>
                <a className="btn" href={`${audio}${join}download=1`}>
                  Download mp3
                </a>
                {owner && ep.script ? makeAudio(true) : null}
              </>
            ) : manager ? (
              <>
                {owner ? <UploadAudio episodeId={ep.id} /> : null}
              </>
            ) : null}
            {owner ? <RegenerateButton episodeId={ep.id} /> : null}
            {owner && (!ep.audio_url || ep.status === "published") ? <PublishButton episode={ep} /> : null}
            {owner ? <OfficialToggle episodeId={ep.id} initialOfficial={!!ep.is_official} /> : null}
            {owner && currentShow ? (
              <OfficialToggle episodeId={ep.id} initialOfficial={!!ep.keep} field="keep" onLabel="Kept forever (undo)" offLabel="Keep forever" />
            ) : null}
            {prompts ? (
              <>
                <CopyCouncilPromptButton label="Copy Quickdraw prompt" prompt={prompts.quickdraw} />
                <CopyCouncilPromptButton label="Copy Scholar prompt" prompt={prompts.scholar} />
              </>
            ) : null}
            {ep.status === "published" ? (
              <Link className="btn secondary" href={`/listen/${rssToken}`}>Public page</Link>
            ) : null}
          </div>
          );
          return (
          <div className="list-item" key={ep.id} style={{ flexDirection: "column", alignItems: "stretch" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                {ep.status === "published" ? <Link href={`/episodes/${ep.id}`} aria-label={`Open ${ep.title}`}>{cover}</Link> : cover}
                {ep.is_official ? <OfficialBadge size={18} /> : null}
                <strong className="episode-title-text">{ep.status === "published" ? <Link className="episode-title-text" href={`/episodes/${ep.id}`}>{ep.title}</Link> : ep.title}</strong>{" "}
                <span className={`tag ${ep.status === "failed" ? "failed" : ep.status === "published" ? "active" : ep.status === "scheduled" ? "scheduled" : ""}`}>
                  {ep.status === "scheduled" && ep.scheduled_for ? `ready · comes out ${fmtSlot(ep.scheduled_for)}` : ep.status}
                </span>{" "}
                <CorrectionFlag compact corrections={parseCorrections(ep.corrections)} href={ep.status === "published" ? `/episodes/${ep.id}` : undefined} />{" "}
                <div className="muted">
                  {fmtDuration(ep.duration_seconds)} · {fmtSize(ep.byte_size)} ·{" "}
                  {new Date(ep.created_at).toLocaleString()}
                </div>
              </div>
              {manager ? (
                // What gets it finished and out stays in view. The rest is one tap away.
                <div className="episode-tools">
                  {!ep.audio_url && ep.script ? makeAudio() : null}
                  {owner && ep.audio_url && ep.status !== "published" ? <PublishButton episode={ep} /> : null}
                  <details>
                    <summary>More for this episode</summary>
                    {notes}
                    {tools}
                  </details>
                </div>
              ) : tools}
            </div>

            {manager && !owner && ep.status === "draft" ? (
              <p className="muted" style={{ marginTop: 8 }}>
                {ep.audio_url
                  ? "Only you can see this one. NEON is holding it for a check before it goes public."
                  : "Only you can see this one until it passes its checks and its audio is ready."}
              </p>
            ) : null}

            {owner && !ep.audio_url ? (
              <p className="muted" style={{ marginTop: 8 }}>
                {failedCheck
                  ? "No audio yet: the fact check found problems. Make audio anyway reads the script as it is, and the episode stays a draft until you publish it."
                  : "No audio yet. A script is read aloud once it passes its checks."}{" "}
                You can also narrate it yourself (e.g. in Muse), upload the file, then publish.
              </p>
            ) : null}

            {feedAudio ? (
              <EpisodeAudio track={{ id: ep.id, src: feedAudio, title: ep.title, showTitle, art }} />
            ) : audio ? (
              <audio controls preload="none" src={audio} aria-label={`Audio player: ${ep.title}`} />
            ) : null}

            {ep.show_notes ? (
              <details style={{ marginTop: 10 }}>
                <summary className="muted">Show notes</summary>
                <pre style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{ep.show_notes}</pre>
              </details>
            ) : null}

            <details style={{ marginTop: 6 }}>
              <summary className="muted">Transcript / script</summary>
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{ep.script}</pre>
            </details>
          </div>
          );
        })
      )}
    </div>
  );
}

/** For Advanced options: the feed, who checks episodes, and what happened to each one. */
export function ShowRecords({ showId, owner, rssToken, feedPath, councilEnabled, councilStrict, runs, episodes }: {
  showId: string;
  owner: boolean;
  rssToken: string;
  feedPath?: string;
  councilEnabled: boolean;
  councilStrict: boolean;
  runs: Run[];
  episodes: Pick<Episode, "id" | "duration_seconds">[];
}) {
  return (
    <div className="panel">
      <h2>Feed and history</h2>
      <p className="muted" style={{ overflowWrap: "anywhere" }}>
        RSS feed: <a href={feedPath ?? `/feed/${rssToken}`}>{feedPath ?? `/feed/${rssToken}`}</a>. Submit this URL once
        to Apple Podcasts Connect and Spotify for Podcasters; newly published episodes then
        appear there automatically.
      </p>
      {owner ? <CouncilToggle showId={showId} initialEnabled={councilEnabled} initialStrict={councilStrict} /> : null}
      <h3 style={{ marginTop: 24 }}>Run history</h3>
      {runs.length === 0 ? (
        <p className="muted">No generation runs yet.</p>
      ) : (
        runs.map((run) => {
          const episode = episodes.find((item) => item.id === run.episode_id);
          const cost = run.cost_cents === null ? "—" : `$${(run.cost_cents / 100).toFixed(2)}`;
          return (
            <div className="list-item" key={run.id}>
              <div>
                <span
                  className={`tag ${
                    run.status === "done" ? "active" : run.status === "failed" ? "failed" : ""
                  }`}
                >
                  {run.status}
                </span>{" "}
                <span className="muted">
                  {fmtDuration(episode?.duration_seconds ?? null)} · {cost}
                  {run.attempt_count > 0 ? ` · attempt ${run.attempt_count}/5` : ""}
                </span>
                {run.error ? <div className={run.status === "done" ? "muted" : "error"}>{run.error}</div> : null}
              </div>
              <span className="muted">{new Date(run.started_at).toLocaleString()}</span>
            </div>
          );
        })
      )}
    </div>
  );
}
