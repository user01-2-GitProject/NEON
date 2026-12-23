"use client";

// The short way to a first show, for people who typed an idea on the home
// page: check the idea, check the name, press one button. Everything else has
// a default and can be changed later. The full card stays at /shows/new.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SHOWS_STAY } from "@/lib/contact";
import { readJson } from "@/components/generation-client";
import { showCardProblems, showCardSpec } from "@/lib/show-card";
import { IDEA_MAX, carryToFullForm, draftFromIdea, nameFromIdea, saveIdea, savedIdea } from "@/lib/show-idea";

export default function QuickShow() {
  const router = useRouter();
  const [idea, setIdea] = useState("");
  // null = they haven't typed a name, so it keeps following the idea.
  const [name, setName] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setIdea(savedIdea()); setLoaded(true); }, []);
  useEffect(() => { if (loaded) saveIdea(idea); }, [idea, loaded]);

  // They already have a show by this name, maybe from a first try whose answer got lost.
  const [existing, setExisting] = useState<string | null>(null);

  const title = name ?? nameFromIdea(idea);

  async function create() {
    const draft = draftFromIdea(idea, title);
    const problem = idea.trim() ? showCardProblems(draft)[0] : "Tell us what it's about first.";
    if (problem) return setError(problem);
    setError(null);
    setExisting(null);
    setProgress("Making your show…");
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
      const res = await fetch("/api/shows/spec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec: showCardSpec(draft, timezone) }),
      });
      if (res.status === 409) {
        const same = (await res.clone().json().catch(() => null)) as { show?: { id: string } } | null;
        setExisting(same?.show?.id ?? null);
      }
      const { show } = await readJson<{ show: { id: string } }>(res, "quick-show-create");
      saveIdea("");
      setProgress("Starting your first episode…");
      // The show exists now. If the episode doesn't start, its page says so
      // and offers the button again, so go there either way.
      const run = await fetch(`/api/shows/${show.id}/generate`, { method: "POST" })
        .then((r) => readJson<{ runId: string }>(r, "quick-show-generate"))
        .catch(() => null);
      router.push(`/shows/${show.id}${run ? `?runId=${encodeURIComponent(run.runId)}` : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setProgress(null);
    }
  }

  return (
    <form className="panel quick-show" noValidate onSubmit={(e) => { e.preventDefault(); void create(); }}>
      <h1>Your podcast</h1>
      <fieldset disabled={!loaded || progress !== null}>
        <label htmlFor="qs-idea">What it&apos;s about</label>
        <textarea id="qs-idea" rows={3} value={idea} maxLength={IDEA_MAX} placeholder="The stories behind classic video games" onChange={(e) => setIdea(e.target.value)} />
        <label htmlFor="qs-name">Name</label>
        <input id="qs-name" value={title} maxLength={200} placeholder="Pick a name" onChange={(e) => setName(e.target.value)} />
        <p className="muted">
          We&apos;ll write a 10 minute episode and read it aloud in a free voice. You can change the name, voice, length and schedule later.
        </p>
        {error ? (
          <p className="error" role="alert">
            {error} {error.includes("/plans") ? <Link href="/plans">See plans</Link> : null}
            {existing ? <Link href={`/shows/${existing}`}>Open that show</Link> : null}
          </p>
        ) : null}
        <button type="submit">{progress ?? "Make my first episode"}</button>
        <p className="muted">{SHOWS_STAY} See the <Link href="/terms#your-shows">Terms</Link>.</p>
      </fieldset>
      <p className="muted">
        Want to choose the hosts, tone and schedule first? <Link href="/shows/new" onClick={() => carryToFullForm(idea, title)}>Use the full form</Link>
      </p>
    </form>
  );
}
