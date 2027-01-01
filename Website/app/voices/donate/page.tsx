import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import DonateVoice from "@/components/donate/DonateVoice";
import { donationsAre, personHere } from "@/lib/voice-donation-door";
import { donorState } from "@/lib/voice-donation-state";
import "../voice-donation.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Switched off, the page isn't there, and neither is its name.
export const generateMetadata = async (): Promise<Metadata> => ((await donationsAre()) ? { title: "Donate your voice | NEON", robots: { index: false, follow: false } } : { robots: { index: false, follow: false } });

// The only page that may use the microphone (next.config.mjs), so links to it
// have to load it whole: <a href>, never <Link>.
export default async function DonatePage() {
  const mode = await donationsAre();
  const who = await personHere();
  if (!mode || (mode === "test" && !who)) notFound();
  if (!who) redirect("/login?next=/voices/donate");
  const first = await donorState(who);
  if (mode === "closing" && !["recording", "waiting", "in_use", "paused"].includes(first.voice?.status ?? "")) notFound();
  return <DonateVoice first={first} />;
}
