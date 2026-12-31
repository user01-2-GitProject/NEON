"use client";

// Changing a show that exists: the button that makes an episode with the
// changes stays in view, then both covers, then every line. A new episode never
// replaces an old one.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import CoverArt from "@/components/CoverArt";
import ShowLines from "@/components/ShowLines";
import Spinner from "@/components/Spinner";
import { offersPlans, readJson } from "@/components/generation-client";

export default function ChangeShow({ showId, title, art, imageUrl, episodeUrl, reads }: {
  showId: string;
  title: string;
  art: string;
  imageUrl: string | null;
  episodeUrl: string | null;
  /** NEON reads it aloud. Otherwise the person records it, from the show's page. */
  reads: boolean;
}) {
  const router = useRouter();
  const settled = useRef<(() => Promise<boolean>) | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; plans?: boolean } | null>(null);

  async function generate() {
    setBusy(true);
    setProblem(null);
    try {
      if (!(await settled.current?.())) throw new Error("One change didn't save yet. Fix it, then press this again.");
      const res = await fetch(`/api/shows/${showId}/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "standard" }) });
      const { runId } = await readJson<{ runId: string }>(res, "change-show-generate");
      router.push(`/shows/${showId}?runId=${encodeURIComponent(runId)}`);
    } catch (e) {
      setProblem({ text: e instanceof Error ? e.message : String(e), plans: offersPlans(e) });
      setBusy(false);
    }
  }

  return (
    <div className="show-make">
      <h1>Change anything about {title}</h1>
      <div className="show-make-bar">
        {reads ? <button type="button" disabled={busy} aria-busy={busy} onClick={() => void generate()}>{busy ? <><Spinner />Starting your episode…</> : "Generate episode"}</button> : <Link href={`/shows/${showId}`} className="btn">Go to the show</Link>}
        <p role="status">{busy ? "Next you'll see your episode being made." : reads ? "Makes a new episode with these changes. Your other episodes stay as they are." : "Make a script on the show's page."}</p>
        {problem ? <p className="error" role="alert">{problem.text} {problem.plans ? <Link href="/plans">See the plans</Link> : null}</p> : null}
      </div>
      <CoverArt showId={showId} art={art} imageUrl={imageUrl} episodeUrl={episodeUrl} />
      <ShowLines showId={showId} settled={settled} />
    </div>
  );
}
