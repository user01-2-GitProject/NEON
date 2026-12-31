"use client";

// The one closed section on a show's page for everything a first episode
// doesn't need. A link that points at something inside opens it.
import { useEffect, useRef, type ReactNode } from "react";

export default function AdvancedOptions({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const open = () => {
      const target = document.getElementById(window.location.hash.slice(1));
      if (!target || !box.current?.contains(target)) return;
      box.current.open = true;
      target.scrollIntoView();
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return (
    <details className="advanced-options" id="advanced" ref={box}>
      <summary>Advanced options</summary>
      <p className="muted">You don&apos;t need any of this to make an episode.</p>
      {children}
    </details>
  );
}
