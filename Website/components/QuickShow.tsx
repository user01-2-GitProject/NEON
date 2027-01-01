"use client";

// The four questions (jimmy, Dec 30 2026): what it's about, who hosts, how they
// get on, anything else. Then straight to everything NEON worked out, to change
// or leave alone, with one button that makes the show and its first episode.
// Nothing is made before that press, and the AI is asked once for each set of
// answers. What this page sends and gets back is docs/FOUR-QUESTIONS-CONTRACT.md.
// Every way into a new show opens this. The older card and wizard still work at
// /shows/new?form=card and ?guided=1.
import { myTimeZone } from "@/lib/time-zone";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SHOWS_STAY } from "@/lib/contact";
import CoverArt, { sendCovers, type HeldCovers } from "@/components/CoverArt";
import ShowLines from "@/components/ShowLines";
import Spinner from "@/components/Spinner";
import { reportClientError } from "@/components/report-client";
import { EMPTY_ANSWERS, FOUR_QUESTIONS, answersProblem, type FourAnswers } from "@/lib/four-questions";
import { clearFourDraft, saveFourDraft, savePlan, savedFourDraft, savedPlan, type ShowPlan } from "@/lib/show-idea";

type Problem = { text: string; code?: string };
type Reply = { show?: { id: string; title: string }; plan?: ShowPlan; error?: string; code?: string };

export default function QuickShow() {
  const router = useRouter();
  const [answers, setAnswers] = useState<FourAnswers>(EMPTY_ANSWERS);
  // The same id goes with every try, so a second tap or a lost answer finds
  // the first show instead of making another one.
  const [requestId, setRequestId] = useState("");
  const [step, setStep] = useState<"questions" | "details">("questions");
  const [ready, setReady] = useState(false);
  const [making, setMaking] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  // The latest plan, and whether they pressed the button before it was ready.
  const plan = useRef<ShowPlan | null>(null);
  const pressed = useRef(false);
  const done = useRef(false);
  const busy = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const settled = useRef<(() => Promise<boolean>) | null>(null);
  const covers = useRef<HeldCovers>({ show: null, episode: null });

  useEffect(() => {
    const draft = savedFourDraft();
    setAnswers(draft.answers);
    setRequestId(draft.requestId);
    plan.current = savedPlan(draft.answers);
    if (plan.current) { setReady(true); setStep("details"); }
  }, []);
  const loaded = requestId !== "";
  useEffect(() => { if (step === "details") title.current?.focus({ preventScroll: true }); }, [step]);
  useEffect(() => { if (loaded && !done.current) saveFourDraft(answers, requestId); }, [answers, requestId, loaded]);

  async function send(body: Record<string, unknown>): Promise<Reply> {
    const res = await fetch("/api/shows/four-questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, request_id: requestId }),
    });
    const data = (await res.json().catch(() => null)) as Reply | null;
    if (res.ok && (data?.show || data?.plan)) return data;
    if (!data?.error) reportClientError(new Error("Unexpected API response"), { context: "four-questions", status: res.status });
    return { error: data?.error ?? "We couldn't set up your show just now. Your answers are still here, so try again in a minute.", code: data?.code };
  }
  const lost = (): Reply => ({ error: "We lost the connection. Your answers are still here, so try again." });

  /** The four answers are in: on to the details, worked out on the way. */
  async function next() {
    const missing = answersProblem(answers);
    if (missing) {
      setProblem({ text: missing, code: "about" });
      return document.getElementById("fq-about")?.focus();
    }
    setProblem(null);
    setStep("details");
    window.scrollTo(0, 0);
    plan.current = savedPlan(answers);
    setReady(Boolean(plan.current));
    if (plan.current) return;
    const got = await send({ step: "plan", answers, timezone: myTimeZone() }).catch(lost);
    if (got.show) return start(got.show.id);
    if (!got.plan) {
      pressed.current = false;
      setMaking(null);
      setProblem({ text: got.error!, code: got.code });
      return setStep("questions");
    }
    plan.current = got.plan;
    savePlan(answers, got.plan);
    setReady(true);
    if (pressed.current) void make();
  }

  async function make() {
    if (!plan.current) {
      pressed.current = true;
      return setMaking("Finishing the details first…");
    }
    if (busy.current) return;
    busy.current = true;
    pressed.current = false;
    if (settled.current && !(await settled.current())) {
      busy.current = false;
      setMaking(null);
      return setProblem({ text: "One line needs fixing first." });
    }
    setProblem(null);
    setMaking("Making your episode…");
    const got = await send({ spec: plan.current.spec }).catch(lost);
    if (got.show) return start(got.show.id);
    busy.current = false;
    setMaking(null);
    setProblem({ text: got.error!, code: got.code });
  }

  /** The show exists now. If the episode doesn't start, its page says so and
   * offers the button again. */
  async function start(id: string) {
    const { show, episode } = covers.current;
    if (show || episode) setMaking("Adding your cover art…");
    const failed = await sendCovers(id, covers.current);
    setMaking("Starting your first episode…");
    const run = await fetch(`/api/shows/${id}/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "standard" }) })
      .then(async (r) => (r.ok ? ((await r.json()) as { runId: string }) : null))
      .catch(() => null);
    done.current = true;
    clearFourDraft();
    const query = new URLSearchParams([...(run ? [["runId", run.runId]] : []), ...failed.map((f) => [f, "1"])]);
    router.push(`/shows/${id}${query.size ? `?${query}` : ""}`);
  }

  const said = problem && problem.code !== "about" ? (
    <p className="error" role="alert">
      {problem.text} {problem.code === "shows" ? <Link href="/plans">See the plans</Link> : null}
    </p>
  ) : null;

  if (step === "details") {
    return (
      <div className="show-make">
        <h1 tabIndex={-1} ref={title}>Add more details, or make the show as is?</h1>
        <div className="show-make-bar">
          <button type="button" disabled={making !== null} aria-busy={making !== null} onClick={() => void make()}>{making ? <><Spinner />{making}</> : "Generate episode"}</button>
          <p role="status">{making ? "Keep this page open. Next you'll see your episode being made." : ready ? "This makes your show and its first episode, just as it reads below." : "NEON is working out the rest. Press now to make it as is, or wait and look first."}</p>
          {said}
        </div>
        <fieldset disabled={making !== null}>
          <CoverArt onHold={(which, file) => { covers.current[which] = file; }} />
        </fieldset>
        {ready ? (
          <>
            {plan.current!.chosen.filter((c) => c.field === "replaced").map((c) => <p key={c.text} className="show-make-note">{c.text}</p>)}
            <fieldset disabled={making !== null}>
              <ShowLines settled={settled} plan={plan.current!} keep={(p) => { plan.current = p; savePlan(answers, p); setProblem(null); }} />
            </fieldset>
          </>
        ) : (
          <div className="panel show-lines">
            <h2><Spinner />Working on it…</h2>
            <p>The name, the hosts, how they talk, their voices and the first episode ideas will show up here soon. You can change any of them, or none.</p>
          </div>
        )}
        {making || !ready ? null : <button type="button" className="linklike" onClick={() => { setProblem(null); setStep("questions"); }}>← Back to the four questions</button>}
      </div>
    );
  }

  return (
    <form className="panel quick-show" noValidate onSubmit={(e) => { e.preventDefault(); void next(); }}>
      <h1>Your podcast</h1>
      <p className="muted">Four questions. Only the first one needs an answer.</p>
      <fieldset disabled={!loaded}>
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
        {said}
        <button type="submit">Next</button>
        <p className="muted">{SHOWS_STAY} See the <Link href="/terms#your-shows">Terms</Link>.</p>
      </fieldset>
    </form>
  );
}
