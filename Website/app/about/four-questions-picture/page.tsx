"use client";

// TEMPORARY, for the test copy only: the four questions without a sign-in, to
// take pictures of. Nothing is saved and no AI is asked. Removed again in the
// next commit; this must never reach main.
import { useEffect, useState } from "react";
import QuickShow from "@/components/QuickShow";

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

export default function Page() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("/api/shows/four-questions")) return Response.json(MADE, { status: 201 });
      if (url.includes("/generate")) return Response.json({ runId: "x" }, { status: 202 });
      return real(input, init);
    };
    setReady(true);
    return () => { window.fetch = real; };
  }, []);
  return ready ? <div className="container"><QuickShow /></div> : null;
}
