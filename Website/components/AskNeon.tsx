"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";

export type AskNeonProps = {
  className?: string;
  initialQuestion?: string;
  placeholder?: string;
  wizardStep?: string;
};

type Answer = { answer: string; links: { title: string; href: string }[] };

export function AskNeon({
  className,
  initialQuestion = "",
  wizardStep,
  placeholder = "Ask about a podcast or how to use NEON",
}: AskNeonProps) {
  const inputId = useId();
  const inFlight = useRef(false);
  const [question, setQuestion] = useState(initialQuestion.slice(0, 500));
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();
    if (!text || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    setAnswer(null);
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, wizardStep }),
      });
      const result = await response.json() as Answer & { error?: string };
      if (!response.ok) {
        setError(result.error || "Ask NEON is unavailable right now.");
        return;
      }
      setAnswer(result);
    } catch {
      setError("Ask NEON is unavailable right now. Please try again.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <section className={className} aria-labelledby={inputId + "-label"}>
      <form onSubmit={submit}>
        <label id={inputId + "-label"} htmlFor={inputId}>Ask NEON</label>
        <input
          id={inputId}
          name="question"
          type="text"
          placeholder={placeholder}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={500}
          disabled={pending}
          required
        />
        <button className="btn secondary" type="submit" disabled={pending || !question.trim()}>
          Ask
        </button>
      </form>
      <div aria-live="polite">
        {pending && <p>Looking up your question…</p>}
        {error && <p>{error}</p>}
        {answer && (
          <>
            <p>{answer.answer}</p>
            {answer.links.length > 0 && (
              <ul>
                {answer.links.map(({ title, href }) => (
                  <li key={href}><Link href={href}>{title}</Link></li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export default AskNeon;
