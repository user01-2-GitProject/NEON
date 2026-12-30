"use client";

// The four questions (jimmy, Dec 30 2026): what it's about, who hosts, how they
// get on, anything else. One button, then the first episode is on its way.
// NEON picks everything else, says what it picked, and all of it can be changed
// later. What this page sends and gets back is docs/FOUR-QUESTIONS-CONTRACT.md.
// The full card stays at /shows/new.
import Link from "next/link";
import { useEffect, useState } from "react";
import { SHOWS_STAY } from "@/lib/contact";
import { reportClientError } from "@/components/report-client";
import { EMPTY_ANSWERS, FOUR_QUESTIONS, answersProblem, type FourAnswers } from "@/lib/four-questions";
import { carryToFullForm, clearFourDraft, nameFromIdea, saveFourDraft, savedFourDraft } from "@/lib/show-idea";

type Made = {
  title: string;
  tagline: string;
  minutes: number;
  hosts: { name: string; who: string; voice_label: string }[];
  chosen: { field: string; text: string }[];
};
type Result = { href: string; title: string; started: boolean; made: Made | null };
type Problem = { text: string; code?: string };

export default function QuickShow() {
  const [answers, setAnswers] = useState<FourAnswers>(EMPTY_ANSWERS);
  // The same id goes with every try, so a second tap or a lost answer finds
  // the first show instead of making another one.
  const [requestId, setRequestId] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    const draft = savedFourDraft();
    setAnswers(draft.answers);
    setRequestId(draft.requestId);
  }, []);
  const loaded = requestId !== "";
  useEffect(() => { if (loaded && !result) saveFourDraft(answers, requestId); }, [answers, requestId, loaded, result]);

  async function create() {
    const missing = answersProblem(answers);
    if (missing) {
      setProblem({ text: missing, code: "about" });
      return document.getElementById("fq-about")?.focus();
    }
    setProblem(null);
    setProgress("Setting up your show…");
    try {
      const res = await fetch("/api/shows/four-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers, request_id: requestId, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      const data = (await res.json().catch(() => null)) as { show?: { id: string; title: string }; made?: Made; error?: string; code?: string } | null;
      if (!res.ok || !data?.show) {
        if (!data?.error) reportClientError(new Error("Unexpected API response"), { context: "four-questions", status: res.status });
        setProblem({ text: data?.error ?? "We couldn't set up your show just now. Your answers are still here, so try again in a minute.", code: data?.code });
        return setProgress(null);
      }
      setProgress("Starting your first episode…");
      // The show exists now. If the episode doesn't start, its page says so
      // and offers the button again.
      const run = await fetch(`/api/shows/${data.show.id}/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "standard" }) })
        .then(async (r) => (r.ok ? ((await r.json()) as { runId: string }) : null))
        .catch(() => null);
      clearFourDraft();
      setResult({
        href: `/shows/${data.show.id}${run ? `?runId=${encodeURIComponent(run.runId)}` : ""}`,
        title: data.show.title,
        started: Boolean(run),
        made: data.made ?? null,
      });
    } catch {
      setProblem({ text: "We lost the connection. Your answers are still here, so try again." });
    }
    setProgress(null);
  }

  if (result) {
    const { made } = result;
    return (
      <section className="panel quick-show" aria-labelledby="fq-made">
        <h1 id="fq-made" tabIndex={-1} ref={(el) => el?.focus()}>{result.title}</h1>
        {made?.tagline ? <p>{made.tagline}</p> : null}
        <p role="status">{result.started ? "Your show is ready, and your first episode is being made now." : "Your show is ready. You can start the first episode on its page."}</p>
        {made?.hosts.length ? (
          <ul className="quick-show-hosts">
            {made.hosts.map((h) => <li key={h.name}><strong>{h.name}</strong>: {h.who} <span className="muted">Voice: {h.voice_label}</span></li>)}
          </ul>
        ) : null}
        {made?.chosen.length ? (
          <>
            <h2>What we picked for you</h2>
            <ul>{made.chosen.map((c) => <li key={c.field + c.text}>{c.text}</li>)}</ul>
            <p className="muted">You can change any of it on your show&apos;s page.</p>
          </>
        ) : null}
        <Link href={result.href} className="btn">Go to my show</Link>
      </section>
    );
  }

  return (
    <form className="panel quick-show" noValidate onSubmit={(e) => { e.preventDefault(); void create(); }}>
      <h1>Your podcast</h1>
      <p className="muted">Four questions. Only the first one needs an answer.</p>
      <fieldset disabled={!loaded || progress !== null}>
        {FOUR_QUESTIONS.map((q) => (
          <div key={q.id}>
            <label htmlFor={`fq-${q.id}`}>{q.question}</label>
            <textarea
              id={`fq-${q.id}`}
              rows={q.id === "about" ? 3 : 2}
              value={answers[q.id]}
              maxLength={q.max}
              placeholder={q.example}
              required={q.required}
              aria-invalid={problem?.code === q.id || undefined}
              aria-describedby={problem?.code === q.id ? "fq-problem" : undefined}
              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
            />
            {problem?.code === q.id ? <p className="error" role="alert" id="fq-problem">{problem.text}</p> : null}
          </div>
        ))}
        {problem && problem.code !== "about" ? (
          <p className="error" role="alert">
            {problem.text} {problem.code === "shows" ? <Link href="/plans">See the plans</Link> : null}
          </p>
        ) : null}
        <button type="submit">{progress ?? "Make my first episode"}</button>
        <p className="muted">{SHOWS_STAY} See the <Link href="/terms#your-shows">Terms</Link>.</p>
      </fieldset>
      <p className="muted">
        Want to choose the voices, tone and schedule first? <Link href="/shows/new" onClick={() => carryToFullForm(answers.about, nameFromIdea(answers.about))}>Use the full form</Link>
      </p>
    </form>
  );
}
