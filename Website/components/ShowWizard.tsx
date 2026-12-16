"use client";

// Mobile-first, one-question-per-page new-show wizard. Every question lives
// in lib/wizard-steps.ts, so adding or trimming questions never touches this
// file. Each screen is small, finger-friendly and carries Back + Skip +
// Next; Save goes to localStorage on every keystroke so a closed tab
// doesn't lose progress.
//
// The walk is grouped into tabs (Show / Host 1 / Host 2 if two hosts), with a
// review screen at the very end showing every filled answer as a one-sentence
// preview. Create requires a two-click confirm ("are you sure?") because
// changes after Create start costing money. Finish creates the show from
// the answers and redirects to the show page, whose Edit show button keeps
// editing.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { HOST_PRESETS } from "@/lib/voices";
import { exampleForFormat, exampleListenPath } from "@/lib/example-shows";
import { parseTrickyWords } from "@/lib/pronounce";
import TrickyWordsFinder from "@/components/TrickyWordsFinder";
import ShowPreview from "@/components/ShowPreview";
import AskNeon from "@/components/AskNeon";
import { readJson } from "@/components/generation-client";
import {
  BRIEF_BASE_KEY,
  BRIEF_EDIT_KEY,
  CUSTOM_HOST,
  EMPTY_WIZARD,
  brandedTitle,
  cadenceFromAnswer,
  cleanScheduleTime,
  composeWizardBody,
  formatIdFromLabel,
  grayedChoices,
  isRequired,
  minutesFromLengthAnswer,
  missingRequired,
  readMulti,
  reviewLines,
  wizardChapters,
  wizardProgress,
  weekdayFromAnswer,
  weekdaysFromAnswer,
  wizardBrief,
  writeMulti,
  wizardHost,
  type WizardDraft,
  type WizardStep,
} from "@/lib/wizard-steps";
import { SHOW_FORMATS } from "@/lib/show-formats";
import { needsFreshEpisodes } from "@/lib/show-kind";
import { makeAheadLine } from "@/lib/make-ahead";

const DRAFT_KEY = "neon.wizard.draft.v2";

export default function ShowWizard() {
  const router = useRouter();
  const [draft, setDraft] = useState<WizardDraft>(EMPTY_WIZARD);
  const [stepIdx, setStepIdx] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const firstInput = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { draft?: WizardDraft; stepIdx?: number };
        if (saved.draft) setDraft({ ...EMPTY_WIZARD, ...saved.draft, answers: { ...EMPTY_WIZARD.answers, ...saved.draft.answers } });
        if (typeof saved.stepIdx === "number") setStepIdx(saved.stepIdx);
      }
    } catch {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ draft, stepIdx })); } catch {}
  }, [draft, stepIdx, loaded]);

  const chapters = useMemo(() => wizardChapters(draft), [draft]);
  const flat = useMemo(() => chapters.flatMap((c, n) => c.steps.map((s) => ({ step: s, chapter: c.chapter, n }))), [chapters]);
  const clampedIdx = Math.min(stepIdx, Math.max(0, flat.length - 1));
  const slot = flat[clampedIdx];
  const step = slot?.step;
  const tabInfo = slot?.chapter;
  const [chaptersOpen, setChaptersOpen] = useState(false);
  function jumpToChapter(id: string) {
    const i = flat.findIndex((f) => f.chapter.id === id);
    if (i >= 0) setStepIdx(i);
    setReviewing(false);
    setConfirming(false);
    setChaptersOpen(false);
  }

  const progress = step ? wizardProgress(draft, step.id) : { current: 1, total: 1 };

  useEffect(() => {
    firstInput.current?.focus();
  }, [clampedIdx, step?.id, reviewing]);

  function setAnswer(id: string, value: string) {
    if (id === "title") setDraft((d) => ({ ...d, title: value }));
    else if (id === "format") setDraft((d) => ({ ...d, format: formatIdFromLabel(value), answers: { ...d.answers, format: value } }));
    else if (id === "host_count") setDraft((d) => ({ ...d, host_count: value === "Two hosts" ? 2 : 1, answers: { ...d.answers, host_count: value } }));
    else setDraft((d) => ({ ...d, answers: { ...d.answers, [id]: value } }));
  }
  function valueFor(step: WizardStep): string {
    if (step.id === "title") return draft.title;
    return draft.answers[step.id] ?? "";
  }

  const atLastStep = clampedIdx === flat.length - 1;
  const canNext = !step
    ? true
    : step.type === "time" && valueFor(step).trim()
      ? Boolean(cleanScheduleTime(valueFor(step)))
      : isRequired(step, draft) ? valueFor(step).trim().length > 0 : true;

  async function finish() {
    setBusy(true);
    setGenerationProgress("Creating show…");
    setError(null);
    try {
      // Hosts must have a name (lib/show-spec.ts validateShowSpec). wizardHost
      // uses the selected preset only for voice/persona; names are always user-entered.
      const hosts = draft.host_count === 2 ? [wizardHost(draft, 1), wizardHost(draft, 2)] : [wizardHost(draft, 1)];
      // A weekly show airs on the day picked here, so it's stored as "on
      // these days" with that one day (a plain weekly cadence would air on
      // whatever weekday the show happened to be made).
      // "On days I pick" stores every picked day the same way.
      const picked = cadenceFromAnswer(draft.answers.cadence);
      const weekday = picked === "weekly" ? weekdayFromAnswer(draft.answers.air_day) : null;
      const days = picked === "days" ? weekdaysFromAnswer(draft.answers.air_days) : weekday ? [weekday] : [];
      const cadence = days.length ? "days" : picked === "days" ? "manual" : picked;
      // The plan as shown (and maybe edited) on the review screen.
      const body = wizardBrief(draft);
      const spec = {
        // "N.E.O.N. - " prefix is hardcoded so every show carries the brand
        // through to Apple and Spotify (jimmy + Matt, Nov 25).
        title: brandedTitle(draft.title),
        tagline: draft.answers.about?.trim() ?? "",
        category: draft.format,
        genres: [SHOW_FORMATS.find((f) => f.id === draft.format)?.genre].filter((g): g is string => Boolean(g)),
        hosts,
        cadence,
        ...(days.length ? { days } : {}),
        schedule_time: cleanScheduleTime(draft.answers.schedule_time) || "08:00",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York",
        target_minutes: minutesFromLengthAnswer(draft.answers.length, 10),
        language: "en",
        explicit: /explicit/i.test(draft.answers.explicit || ""),
        narration_mode: "auto",
        image_url: "",
        body,
        pronunciations: parseTrickyWords(draft.answers.tricky_words || ""),
      };
      const res = await fetch("/api/shows/spec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec }),
      });
      const data = await readJson<{ show: { id: string } }>(res, "create-show");
      try { localStorage.removeItem(DRAFT_KEY); } catch {}
      // Honor "Make the first full episode now?" from the review screen.
      // The show already exists here, so a failed start must not keep the
      // owner on Review: a second Create would make a duplicate show. Go to
      // the show page either way; its Generate button can try again.
      let runId: string | undefined;
      if (draft.answers.preview === "yes") {
        setGenerationProgress("Starting the first episode…");
        try {
          const response = await fetch(`/api/shows/${data.show.id}/generate`, { method: "POST" });
          ({ runId } = await readJson<{ runId: string }>(response, "wizard-start-generation"));
        } catch {
          runId = undefined;
        }
      }
      router.push(`/shows/${data.show.id}${runId ? `?runId=${encodeURIComponent(runId)}` : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setConfirming(false);
    } finally {
      setBusy(false);
      setGenerationProgress(null);
    }
  }

  if (!loaded) return <p className="muted">Loading…</p>;

  // ---- Review phase: shown after the last step. ----
  if (reviewing) {
    const lines = reviewLines(draft);
    // Same host and voice that Create will save (wizardHost).
    const host1 = wizardHost(draft, 1);
    const previewHost = host1.name;
    const previewVoice = host1.voice;
    const previewAnswer = draft.answers.preview ?? "yes";
    const missing = missingRequired(draft);
    const goTo = (id: string) => {
      const i = flat.findIndex((f) => f.step.id === id);
      if (i >= 0) setStepIdx(i);
      setReviewing(false);
      setConfirming(false);
    };
    return (
      <div className="wizard">
        <div className="wizard-tab-header">
          <span className="wizard-tab-label">Review</span>
          <span className="wizard-tab-pos muted">Last stop before Create</span>
        </div>
        <div className="wizard-card">
          <h2>Your show so far</h2>
          <p className="muted">
            It'll be called <strong>{brandedTitle(draft.title) || "(untitled)"}</strong>.
            Tap <em>Back</em> to change anything, or create the show below.
          </p>
          {lines.length ? (
            <dl className="wizard-review">
              {lines.map(({ step, line }) => (
                <div key={step.id} className="wizard-review-row">
                  <dt>{step.question}</dt>
                  <dd>{line}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="muted">You skipped every question — we'll use sensible defaults.</p>
          )}
          {cadenceFromAnswer(draft.answers.cadence) !== "manual" ? <MakeAheadNote draft={draft} /> : null}
          <hr style={{ margin: "16px 0", borderColor: "var(--tint-2)" }} />
          <ShowPlanEditor draft={draft} setDraft={setDraft} />
          <hr style={{ margin: "16px 0", borderColor: "var(--tint-2)" }} />
          <ShowPreview
            draft={draft}
            hostName={previewHost}
            voice={previewVoice}
            onVoiceChange={(v) => setAnswer("host1_voice", v)}
          />
          <hr style={{ margin: "16px 0", borderColor: "var(--tint-2)" }} />
          <h3 style={{ marginTop: 0 }}>Make the first full episode now?</h3>
          <p className="muted">You can also do this later from the show page.</p>
          <div className="wizard-choices wizard-choices-row">
            {["yes", "no"].map((c) => (
              <button
                key={c}
                type="button"
                className={`wizard-choice${previewAnswer === c ? " wizard-choice-selected" : ""}`}
                aria-pressed={previewAnswer === c}
                onClick={() => setAnswer("preview", c)}
              >
                <span className="wizard-choice-title">{c === "yes" ? "Yes" : "No"}</span>
              </button>
            ))}
          </div>
        </div>
        {missing.length ? (
          <p className="error" role="alert">
            Still needed before Create:{" "}
            {missing.map((s, i) => (
              <span key={s.id}>
                {i ? ", " : ""}
                <button type="button" className="linklike" onClick={() => goTo(s.id)}>{s.question}</button>
              </span>
            ))}
          </p>
        ) : null}
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="wizard-nav">
          <button type="button" className="btn secondary" disabled={busy} onClick={() => router.push("/")}>
            Cancel
          </button>
          <button type="button" className="btn secondary" disabled={busy} onClick={() => { setReviewing(false); setConfirming(false); }}>
            Back
          </button>
          {confirming ? (
            <>
              <button type="button" className="btn secondary" disabled={busy} onClick={() => setConfirming(false)}>
                Keep editing
              </button>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void finish()}>
                {busy ? generationProgress || "Creating…" : "Yes, create it"}
              </button>
            </>
          ) : (
            <button type="button" className="btn primary" disabled={busy || missing.length > 0} onClick={() => setConfirming(true)}>
              Create show
            </button>
          )}
        </div>
        {confirming ? (
          <p className="muted" style={{ marginTop: 8, fontSize: 13, textAlign: "center" }}>
            Changes after Create start costing a bit per edit.
          </p>
        ) : (
          <p className="muted" style={{ marginTop: 8, fontSize: 13, textAlign: "center" }}>
            Three free changes after the show is made.
          </p>
        )}
      </div>
    );
  }

  // ---- Step phase. ----
  if (!step || !tabInfo) return <p className="muted">Loading…</p>;

  return (
    <div className="wizard">
      <div className="wizard-tab-header">
        <button
          type="button"
          className="wizard-tab-label wizard-chapter-button"
          aria-expanded={chaptersOpen}
          onClick={() => setChaptersOpen((o) => !o)}
        >
          Chapter {slot.n + 1} of {chapters.length}: {tabInfo.label} ▾
        </button>
        <span className="wizard-tab-pos muted">Step {progress.current} of {progress.total}</span>
      </div>
      {chaptersOpen ? (
        <nav className="wizard-chapters" aria-label="Chapters">
          {chapters.map((c, n) => (
            <button
              key={c.chapter.id}
              type="button"
              className={`wizard-choice${c.chapter.id === tabInfo.id ? " wizard-choice-selected" : ""}`}
              onClick={() => jumpToChapter(c.chapter.id)}
            >
              {n + 1}. {c.chapter.label} <span className="muted">({c.steps.length})</span>
            </button>
          ))}
        </nav>
      ) : null}
      <WizardProgress current={progress.current} total={progress.total} />
      <div className="wizard-card">
        <StepView step={step} value={valueFor(step)} onChange={(v) => setAnswer(step.id, v)} firstRef={firstInput} />
        {step.id === "schedule_time" ? <MakeAheadNote draft={draft} /> : null}
        {step.id === "title" || step.id === "format" ? (
          // A finished show to copy the feel of. The draft saves as you type,
          // so leaving for /listen doesn't lose their answers.
          (() => {
            const example = exampleForFormat(draft.format);
            return (
              <p className="muted" style={{ marginTop: 16 }}>
                Want a model?{" "}
                <Link href={exampleListenPath(example)}>See a show like this</Link>
                {" — "}{example.title} ({example.formatLabel}).
              </p>
            );
          })()
        ) : null}
        {(step.id === "host1_preset" || step.id === "host2_preset") && valueFor(step) && valueFor(step) !== CUSTOM_HOST ? (
          // Hear the picked host right here, before moving on (jimmy, Nov 26).
          // The preview uses whatever's filled in so far; onVoiceChange lets
          // you A/B voices without leaving the host step.
          (() => {
            const slot = step.id === "host1_preset" ? 1 : 2;
            const host = wizardHost(draft, slot);
            const voiceKey = slot === 1 ? "host1_voice" : "host2_voice";
            return (
              <div style={{ marginTop: 16 }}>
                <ShowPreview
                  draft={draft}
                  hostName={host.name || "Host"}
                  voice={draft.answers[voiceKey] || host.voice}
                  onVoiceChange={(v) => setAnswer(voiceKey, v)}
                />
              </div>
            );
          })()
        ) : null}
        <details style={{ marginTop: 16 }}>
          <summary>Ask about this step</summary>
          <AskNeon key={step.id} wizardStep={step.id} placeholder="What would work well here?" />
        </details>
        {step.id === "tricky_words" ? (
          // Look through what they've typed so far (no show exists yet).
          <TrickyWordsFinder
            getText={() => [draft.title, ...Object.entries(draft.answers).filter(([k]) => k !== "tricky_words").map(([, v]) => v)].join("\n")}
            have={parseTrickyWords(valueFor(step)).map((p) => p.term)}
            onAdd={(t, s) => {
              setDraft((d) => {
                const cur = d.answers.tricky_words || "";
                const next = (cur.trim() ? `${cur.replace(/\s+$/, "")}\n` : "") + `${t} = ${s}`;
                return { ...d, answers: { ...d.answers, tricky_words: next } };
              });
            }}
          />
        ) : null}
      </div>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="wizard-nav">
        <button
          type="button"
          className="btn secondary"
          onClick={() => setStepIdx(Math.max(0, clampedIdx - 1))}
          disabled={clampedIdx === 0 || busy}
        >
          Back
        </button>
        {!isRequired(step, draft) ? (
          <button
            type="button"
            className="btn secondary"
            onClick={() => (atLastStep ? setReviewing(true) : setStepIdx(clampedIdx + 1))}
            disabled={busy}
          >
            Skip for now
          </button>
        ) : null}
        {atLastStep ? (
          <button type="button" className="btn primary" disabled={!canNext || busy} onClick={() => setReviewing(true)}>
            Review and create
          </button>
        ) : (
          <button type="button" className="btn primary" disabled={!canNext || busy} onClick={() => setStepIdx(clampedIdx + 1)}>
            Next
          </button>
        )}
      </div>
      <p className="muted" style={{ marginTop: 8, fontSize: 13, textAlign: "center" }}>
        Your answers save as you go. Three free changes after the show is made.
      </p>
      <p className="muted" style={{ marginTop: 4, fontSize: 12, textAlign: "center" }}>
        Done with the wizard?{" "}
        <button type="button" className="linklike" onClick={() => setReviewing(true)} disabled={busy}>
          Skip ahead to review
        </button>
        , or <Link href="/">cancel</Link>.
      </p>
    </div>
  );
}

// Says when this show's episodes get made, by the same rule the scheduler
// uses (lib/make-ahead.ts): news, sports and current events close to air,
// everything else ahead of time.
function MakeAheadNote({ draft }: { draft: WizardDraft }) {
  const fresh = needsFreshEpisodes({
    title: brandedTitle(draft.title),
    style_guide: wizardBrief(draft),
    genres: [SHOW_FORMATS.find((f) => f.id === draft.format)?.genre].filter((g): g is string => Boolean(g)),
  });
  return (
    <p className="wizard-make-ahead" role="note">
      <strong>{fresh ? "Made close to air." : "Made ahead of time."}</strong> {makeAheadLine(fresh)}
    </p>
  );
}

// "Your show plan": the notes the writer reads before every episode, built
// from the answers. Owners can read and change it here, before Create and
// before any episode (and its cost) is made (jimmy, Dec 15). Never call it
// "markdown" or "md" on screen.
function ShowPlanEditor({ draft, setDraft }: {
  draft: WizardDraft;
  setDraft: React.Dispatch<React.SetStateAction<WizardDraft>>;
}) {
  const fromAnswers = composeWizardBody(draft);
  const edited = draft.answers[BRIEF_EDIT_KEY];
  const isEdited = typeof edited === "string";
  const stale = isEdited && draft.answers[BRIEF_BASE_KEY] !== fromAnswers;
  const [open, setOpen] = useState(isEdited);
  const clearEdit = () =>
    setDraft((d) => {
      const answers = { ...d.answers };
      delete answers[BRIEF_EDIT_KEY];
      delete answers[BRIEF_BASE_KEY];
      return { ...d, answers };
    });
  return (
    <section aria-labelledby="show-plan-heading">
      <h3 id="show-plan-heading" style={{ marginTop: 0 }}>Your show plan</h3>
      <p className="muted">
        This is what NEON reads before writing every episode. Look it over and change anything you like. Nothing is made
        or charged until you create the show.
      </p>
      {open ? (
        <>
          <textarea
            className="wizard-input"
            aria-label="Your show plan"
            rows={14}
            maxLength={20000}
            value={isEdited ? edited : fromAnswers}
            placeholder="Tell NEON what the show is about, who it's for and how it should sound."
            onChange={(e) => {
              const text = e.target.value;
              setDraft((d) => ({
                ...d,
                answers: {
                  ...d.answers,
                  [BRIEF_EDIT_KEY]: text,
                  [BRIEF_BASE_KEY]: typeof d.answers[BRIEF_EDIT_KEY] === "string" ? d.answers[BRIEF_BASE_KEY] ?? fromAnswers : fromAnswers,
                },
              }));
            }}
            style={{ fontFamily: "inherit", fontSize: 15 }}
          />
          {stale ? (
            <p className="wizard-make-ahead" role="note">
              You changed some answers after editing your plan, so the plan doesn't show them yet.{" "}
              <button type="button" className="linklike" onClick={clearEdit}>Use my new answers</button> (this replaces
              your typed changes).
            </p>
          ) : null}
          <p className="muted" style={{ fontSize: 13 }}>
            {isEdited ? (
              <>
                Saved with your changes.{" "}
                <button type="button" className="linklike" onClick={clearEdit}>Undo my changes</button>
              </>
            ) : (
              "Lines that start with ## are just headings."
            )}
          </p>
        </>
      ) : (
        <button type="button" className="btn secondary" onClick={() => setOpen(true)}>
          Look at and edit my show plan
        </button>
      )}
    </section>
  );
}

function WizardProgress({ current, total }: { current: number; total: number }) {
  return (
    <div className="wizard-progress" aria-label={`Step ${current} of ${total}`}>
      <div className="wizard-progress-bar" style={{ width: `${(current / total) * 100}%` }} />
      <span className="wizard-progress-label">{current} / {total}</span>
    </div>
  );
}

function StepView({ step, value, onChange, firstRef }: {
  step: WizardStep;
  value: string;
  onChange: (v: string) => void;
  firstRef: React.MutableRefObject<HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement | null>;
}) {
  const textareaMax = step.maxLength || 2000;
  const charsLeft = step.type === "textarea" && step.maxLength ? Math.max(0, step.maxLength - value.length) : null;
  return (
    <>
      <h2>{step.question}</h2>
      {step.help ? <p className="muted">{step.help}</p> : null}
      {step.type === "text" ? (
        <input
          ref={(el) => { firstRef.current = el; }}
          className="wizard-input"
          value={value}
          placeholder={step.placeholder || ""}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          maxLength={step.maxLength || 200}
        />
      ) : step.type === "textarea" ? (
        <>
          <textarea
            ref={(el) => { firstRef.current = el; }}
            className="wizard-input"
            rows={5}
            value={value}
            placeholder={step.placeholder || ""}
            onChange={(e) => onChange(e.target.value.slice(0, textareaMax))}
            maxLength={textareaMax}
          />
          {charsLeft !== null ? (
            <p className="muted" style={{ marginTop: 4, fontSize: 12, textAlign: "right" }}>
              {charsLeft.toLocaleString()} characters left
            </p>
          ) : null}
        </>
      ) : step.type === "choice" ? (
        <div className="wizard-choices">
          {(step.choices || []).map((c, i) => (
            <button
              key={c}
              ref={i === 0 ? ((el) => { firstRef.current = el; }) : undefined}
              type="button"
              className={`wizard-choice${value === c ? " wizard-choice-selected" : ""}`}
              aria-pressed={value === c}
              onClick={() => onChange(c)}
            >
              <span className="wizard-choice-title">{c}</span>
            </button>
          ))}
        </div>
      ) : step.type === "yesno" ? (
        <div className="wizard-choices wizard-choices-row">
          {["yes", "no"].map((c, i) => (
            <button
              key={c}
              ref={i === 0 ? ((el) => { firstRef.current = el; }) : undefined}
              type="button"
              className={`wizard-choice${value === c ? " wizard-choice-selected" : ""}`}
              aria-pressed={value === c}
              onClick={() => onChange(c)}
            >
              <span className="wizard-choice-title">{c === "yes" ? "Yes" : "No"}</span>
            </button>
          ))}
        </div>
      ) : step.type === "multi" ? (
        <div className="wizard-choices">
          {(() => {
            const picked = readMulti(value);
            const gray = new Set(grayedChoices(step, picked));
            return (step.choices || []).map((c, i) => {
              const isPicked = picked.includes(c);
              const isGray = !isPicked && gray.has(c);
              return (
                <button
                  key={c}
                  ref={i === 0 ? ((el) => { firstRef.current = el; }) : undefined}
                  type="button"
                  disabled={isGray}
                  className={`wizard-choice${isPicked ? " wizard-choice-selected" : ""}${isGray ? " wizard-choice-gray" : ""}`}
                  aria-pressed={isPicked}
                  onClick={() => {
                    const next = isPicked ? picked.filter((p) => p !== c) : [...picked, c];
                    onChange(writeMulti(next));
                  }}
                >
                  <span className="wizard-choice-title">{c}</span>
                </button>
              );
            });
          })()}
        </div>
      ) : step.type === "host" ? (
        <div className="wizard-choices">
          {HOST_PRESETS.map((h, i) => (
            <button
              key={h.id}
              ref={i === 0 ? ((el) => { firstRef.current = el; }) : undefined}
              type="button"
              className={`wizard-choice${value === h.id ? " wizard-choice-selected" : ""}`}
              aria-pressed={value === h.id}
              onClick={() => onChange(h.id)}
            >
              <span className="wizard-choice-title">{h.label}</span>
              <span className="muted" style={{ fontSize: 13 }}>{h.blurb}</span>
            </button>
          ))}
          <button
            type="button"
            className={`wizard-choice${value === CUSTOM_HOST ? " wizard-choice-selected" : ""}`}
            aria-pressed={value === CUSTOM_HOST}
            onClick={() => onChange(CUSTOM_HOST)}
          >
            <span className="wizard-choice-title">Build my own</span>
            <span className="muted" style={{ fontSize: 13 }}>Give them a name, then tell us about them.</span>
          </button>
          <p className="muted" style={{ fontSize: 12, margin: "4px 0 0" }}>All of these voices are free.</p>
        </div>
      ) : step.type === "time" ? (
        // Quick picks, plus a box for any exact minute (5:01 airs at 5:01).
        <>
          <div className="wizard-choices wizard-choices-row" style={{ flexWrap: "wrap" }}>
            {(step.choices || []).map((c, i) => (
              <button
                key={c}
                ref={i === 0 ? ((el) => { firstRef.current = el; }) : undefined}
                type="button"
                className={`wizard-choice${cleanScheduleTime(value) === c ? " wizard-choice-selected" : ""}`}
                aria-pressed={cleanScheduleTime(value) === c}
                onClick={() => onChange(c)}
              >
                <span className="wizard-choice-title">{c}</span>
              </button>
            ))}
          </div>
          <label className="muted" style={{ display: "block", marginTop: 16 }}>
            Or set an exact time
            <input
              className="wizard-input"
              type="time"
              step={60}
              value={cleanScheduleTime(value)}
              onChange={(e) => onChange(e.target.value)}
              style={{ display: "block", marginTop: 6, maxWidth: 200 }}
            />
          </label>
          {value && !cleanScheduleTime(value) ? (
            <p className="error" role="alert">Use a time like 05:01 or 17:30.</p>
          ) : null}
        </>
      ) : step.type === "scale" ? (
        <div className="wizard-scale">
          <div className="wizard-scale-labels">
            <span>{step.minLabel || String(step.min ?? 1)}</span>
            <span>{step.maxLabel || String(step.max ?? 5)}</span>
          </div>
          <div className="wizard-scale-dots">
            {Array.from({ length: (step.max ?? 5) - (step.min ?? 1) + 1 }, (_, i) => (step.min ?? 1) + i).map((n, i) => (
              <button
                key={n}
                ref={i === 0 ? ((el) => { firstRef.current = el; }) : undefined}
                type="button"
                className={`wizard-scale-dot${value === String(n) ? " wizard-scale-dot-selected" : ""}`}
                onClick={() => onChange(String(n))}
                aria-label={`${n}`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
