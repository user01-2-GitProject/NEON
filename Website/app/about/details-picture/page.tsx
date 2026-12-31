"use client";
// Temporary, for pictures on the test copy. Removed before this goes live.
import { useEffect, useState } from "react";
import QuickShow from "@/components/QuickShow";
import FirstEpisode from "@/components/FirstEpisode";
import { readAnswers, readDesign, showFromDesign } from "@/lib/four-questions";
import { saveFourDraft, savePlan } from "@/lib/show-idea";

export default function Picture() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const answers = readAnswers({ about: "Fixing one old sailboat", hosts: "Rosa and her nephew Theo" });
    saveFourDraft(answers, crypto.randomUUID());
    if (!location.search.includes("questions")) savePlan(answers, {
      kokoro: false, chosen: [],
      spec: showFromDesign(readDesign({
        titles: ["Dry Rot"], tagline: "An aunt, a nephew and the boat that is winning.", facts: "owner", when: "timeless",
        target: "One 1974 sloop in one driveway, one repair an episode.", listener: "People with an unfinished project", sound: "Dry, warm and a bit cross.",
        hosts: [
          { name: "Rosa", gender: "woman", who: "71, welded ore boats for thirty years.", talks: "Short. Asks one question and waits.", habit: "Taps the hull before she answers.", touchy: "Shortcuts.", lines: ["Did the video get wet?", "Sand it again."] },
          { name: "Theo", gender: "man", who: "26, drives a delivery van.", talks: "Fast, corrects himself halfway.", habit: "Counts the money left.", touchy: "Being called the help.", lines: ["Okay, so, no.", "I had a plan."] },
        ],
        moves: ["Theo quotes a video, Rosa asks if the video ever got wet."], exchange: [],
        shape: ["What broke since last time", "One repair, start to finish"], ideas: ["The garboard plank", "The bilge pump that isn't", "Paint day", "The wrong screws"], keep: ["The boat has no name yet"],
      }), answers),
    });
    setReady(true);
  }, []);
  const show = { showId: "5a0c0000-0000-4000-8000-000000000002", title: "Dry Rot", art: "/icon-512.png" };
  if (ready && location.search === "?making") window.fetch = async () => Response.json({ status: "running", state: "running" });
  const q = ready ? location.search : "";
  if (q === "?making") return <div className="container"><FirstEpisode {...show} run={{ id: "x", status: "running", episode_id: null, error: null }} episode={null} /></div>;
  if (q === "?ready") return <div className="container"><FirstEpisode {...show} run={null} episode={{ id: "y", title: "The Garboard Plank", status: "published", audio_url: "/x.mp3" }} /></div>;
  return <div className="container">{ready ? <QuickShow /> : null}</div>;
}
