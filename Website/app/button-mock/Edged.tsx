"use client";
import { useEffect } from "react";
export default function Edged({ thick }: { thick: boolean }) {
  useEffect(() => { document.body.classList.toggle("thick", thick); document.querySelectorAll(".genre-chip-all").forEach((c) => c.classList.add("genre-chip-active")); }, [thick]);
  return null;
}
