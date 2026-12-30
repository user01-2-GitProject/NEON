"use client";

// What is left of a member's plan, and which kind of episode to make next.
// Shows nothing until the memberships are switched on, or to NEON's own team.
import Link from "next/link";
import { useEffect, useState } from "react";
import { clockTime } from "@/lib/wait-words";

export type EpisodeKind = "standard" | "premium";
interface Allowance { open?: boolean; unit?: string; allowed: number | null; left: number | null; resets_at: string | null }
export interface MyMembership { live: boolean; unlimited: boolean; standard: Allowance; premium: Allowance }

/** Null while memberships don't apply to this person. `again`: change it to ask again. */
export function useMembership(again: string): MyMembership | null {
  const [mine, setMine] = useState<MyMembership | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/api/me/membership", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<MyMembership>) : null))
      .then((m) => { if (on) setMine(m?.live && !m.unlimited ? m : null); })
      .catch(() => {});
    return () => { on = false; };
  }, [again]);
  return mine;
}

const onDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric" }) : "next month");
const row = { display: "flex", gap: 8, minHeight: 44, alignItems: "center" } as const;

export default function EpisodeAllowance({ mine, kind, onKind, disabled }: {
  mine: MyMembership;
  kind: EpisodeKind;
  onKind: (kind: EpisodeKind) => void;
  disabled?: boolean;
}) {
  const { standard, premium } = mine;
  const inPlan = (premium.allowed ?? 0) > 0;
  const today = (standard.left ?? 0) > 0 ? "Today's free episode is ready to make." : `You've made today's free episode. The next one comes ${clockTime(standard.resets_at)}.`;
  if (!inPlan || !premium.open) {
    return <p className="muted">{today}{inPlan ? null : <> Want more? <Link href="/plans">See plans</Link></>}</p>;
  }
  return (
    <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: "10px 0" }}>
      <legend>Which kind?</legend>
      <label style={row}>
        <input type="radio" name="episode-kind" checked={kind === "standard"} onChange={() => onKind("standard")} style={{ width: "auto" }} />
        <span>Standard: free AI and a free voice. {today}</span>
      </label>
      <label style={row}>
        <input type="radio" name="episode-kind" checked={kind === "premium"} onChange={() => onKind("premium")} style={{ width: "auto" }} />
        <span>
          Premium: our better writer, and no waiting in line. {premium.left} of {premium.allowed} {premium.unit} left until {onDay(premium.resets_at)}.
        </span>
      </label>
    </fieldset>
  );
}
