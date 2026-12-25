"use client";
import { useEffect } from "react";
export default function Edged({ on }: { on: boolean }) {
  useEffect(() => { document.body.classList.toggle("edged", on); document.querySelectorAll(".genre-chip-all").forEach((c) => c.classList.add("genre-chip-active")); }, [on]);
  return null;
}
