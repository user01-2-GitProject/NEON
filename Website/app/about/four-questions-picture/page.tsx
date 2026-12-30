"use client";

// TEMPORARY, for the test copy only: the four questions without a sign-in, to
// take pictures of. Nothing is saved and no AI is asked. Removed again in the
// next commit; this must never reach main.
import { useEffect, useState } from "react";
import QuickShow from "@/components/QuickShow";
import ShowLines from "@/components/ShowLines";

const MADE = {
  show: { id: "5a0c0000-0000-4000-8000-000000000003", title: "Dry Rot" },
  made: {
    title: "Dry Rot", tagline: "An aunt, a nephew and the boat that is winning.", minutes: 10,
    hosts: [
      { name: "Rosa", who: "71, welded ore boats for thirty years.", voice_label: "American female 5" },
      { name: "Theo", who: "26, drives a delivery van.", voice_label: "American male 3" },
    ],
    chosen: [
      { field: "title", text: "We named it Dry Rot." },
      { field: "length", text: "Episodes are about 10 minutes." },
      { field: "schedule", text: "A new episode is made when you ask for one." },
    ],
  },
};

const line = (key: string, label: string, value: string, feeling: "like" | "dislike" | null = null, can_rate = true) => ({ key, label, value, kind: "text", max: 220, required: true, can_rate, feeling });
const GROUPS = [
  { id: "show", label: "The show", lines: [line("a", "Name", "Dry Rot", null, false), line("b", "Who it's for", "People with a project they can't finish")] },
  { id: "host.0", label: "Rosa", lines: [line("c", "Who they are", "71, welded ore boats for thirty years."), line("d", "How they talk", "Short. Drops the ends off sentences.", "like")] },
  { id: "host.1", label: "Theo", lines: [line("e", "Who they are", "26, drives a delivery van."), line("f", "How they talk", "Long run-ups, then a question.", "dislike")] },
  { id: "ideas", label: "Coming up", lines: [line("g", "Episode idea 1", "The garboard plank")], add: { key: "ideas.new", label: "Add: episode idea", max: 140 } },
];

export default function Page() {
  const [ready, setReady] = useState<"" | "form" | "lines">("");
  useEffect(() => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("/api/shows/four-questions")) return Response.json(MADE, { status: 201 });
      if (url.includes("/generate")) return Response.json({ runId: "x" }, { status: 202 });
      if (url.includes("/lines")) return Response.json({ groups: GROUPS });
      return real(input, init);
    };
    setReady(window.location.search.includes("lines") ? "lines" : "form");
    return () => { window.fetch = real; };
  }, []);
  return ready ? <div className="container">{ready === "form" ? <QuickShow /> : <><h1 className="show-lines-title">Change anything about Dry Rot</h1><ShowLines showId="x" /></>}</div> : null;
}
