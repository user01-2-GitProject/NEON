"use client";
import { useEffect } from "react";
export default function Edged({ on }: { on: boolean }) {
  useEffect(() => { document.body.classList.toggle("edged", on); }, [on]);
  return null;
}
