"use client";

import { useEffect, useState } from "react";
import { ANIMATIONS_KEY, THEME_KEY, type Theme } from "@/lib/theme";

type Mode = "light" | "dark" | "system";

function storedMode(): Mode {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "light" || v === "dark") return v;
  } catch {}
  return "system";
}

function applyTheme(mode: Mode) {
  let resolved: Theme;
  if (mode === "system") {
    resolved = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    try { localStorage.removeItem(THEME_KEY); } catch {}
  } else {
    resolved = mode;
    try { localStorage.setItem(THEME_KEY, mode); } catch {}
  }
  document.documentElement.dataset.theme = resolved;
  return resolved;
}

function isMobileViewport() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(max-width: 680px)").matches;
}

function applyAnimations(value: boolean) {
  if (value) {
    document.documentElement.dataset.animations = "on";
  } else {
    document.documentElement.dataset.animations = "off";
  }
}

export default function AppearanceSettings() {
  const [mode, setMode] = useState<Mode>("system");
  const [resolved, setResolved] = useState<Theme>("dark");
  const [animations, setAnimations] = useState<boolean>(true);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const m = storedMode();
    setMode(m);
    setResolved(applyTheme(m));

    const storedAnim = localStorage.getItem(ANIMATIONS_KEY);
    const next = storedAnim === null ? !isMobileViewport() : storedAnim === "true";
    setAnimations(next);
    applyAnimations(next);
    setIsMobile(isMobileViewport());
  }, []);

  function pick(next: Mode) {
    setMode(next);
    setResolved(applyTheme(next));
  }

  function toggleAnimations() {
    const next = !animations;
    setAnimations(next);
    applyAnimations(next);
    try {
      localStorage.setItem(ANIMATIONS_KEY, next ? "true" : "false");
    } catch {}
  }

  const options: Mode[] = ["light", "dark", "system"];

  return (
    <section className="appearance-settings">
      <h3 className="appearance-heading">Appearance</h3>
      <div className="appearance-toggle" role="radiogroup" aria-label="Theme">
        {options.map((opt) => (
          <button
            key={opt}
            role="radio"
            aria-checked={mode === opt}
            className={`appearance-option${mode === opt ? " appearance-option-active" : ""}`}
            onClick={() => pick(opt)}
          >
            {opt.charAt(0).toUpperCase() + opt.slice(1)}
          </button>
        ))}
      </div>
      <p className="muted" style={{ marginTop: 8 }}>
        Light and dark live here — there is no theme button on Home. Pick once
        and it applies across the whole app.
      </p>

      <div className="appearance-preview">
        <div className="appearance-swatch appearance-swatch-light">
          <span className="appearance-swatch-label">Light</span>
          <span className="appearance-swatch-desc">Cream ground</span>
        </div>
        <div className="appearance-swatch appearance-swatch-dark">
          <span className="appearance-swatch-label">Dark</span>
          <span className="appearance-swatch-desc">Navy ground</span>
        </div>
      </div>

      <div className="appearance-toggle" role="group" aria-label="Animations">
        <button
          type="button"
          className={`appearance-option${animations ? " appearance-option-active" : ""}`}
          aria-pressed={animations}
          onClick={toggleAnimations}
        >
          {animations ? "On" : "Off"}
        </button>
      </div>
      <p className="muted" style={{ marginTop: 8 }}>
        Animations default {isMobile ? "off" : "on"} on this device; toggle to override.
      </p>
    </section>
  );
}
