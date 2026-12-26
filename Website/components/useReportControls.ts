"use client";

import { useEffect, type RefObject } from "react";
import { reportControls } from "@/lib/player-store";

/** Tells the player while these controls are on screen, so the bar at the bottom doesn't repeat them. */
export function useReportControls(ref: RefObject<HTMLElement | null>, episodeId: string) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // The header and the bottom bar cover the edges of the screen.
    const watch = new IntersectionObserver(([entry]) => reportControls(el, entry.isIntersecting ? episodeId : null), { rootMargin: "-120px 0px -64px 0px" });
    watch.observe(el);
    return () => {
      watch.disconnect();
      reportControls(el, null);
    };
  }, [ref, episodeId]);
}
