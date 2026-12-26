"use client";
import { useEffect } from "react";
export default function Edged({ round }: { round: boolean }) {
  useEffect(() => { document.body.classList.toggle("round", round); document.querySelectorAll(".genre-chip-all").forEach((c) => c.classList.add("genre-chip-active")); }, [round]);
  return null;
}
