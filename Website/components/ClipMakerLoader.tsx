"use client";

// The clip maker draws, listens and encodes with the browser's own tools, so it
// is left out of the server entirely.
import dynamic from "next/dynamic";

export default dynamic(() => import("@/components/ClipMaker"), { ssr: false, loading: () => <p role="status">One moment…</p> });
