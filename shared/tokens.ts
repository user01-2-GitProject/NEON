// Shared brand color tokens for NEON.
// Source of truth for both Website (CSS vars) and MobileApp (theme.ts).
// Hex values must match the brand sheet (Art Department/brand-assets/BRAND.md).

export type ThemeName = "light" | "dark";

export type ThemeColors = {
  bg: string;
  card: string;
  text: string;
  heading: string;
  muted: string;
  accent: string;
  onAccent: string;
  border: string;
  hairline: string;
  softGold: string;
  danger: string;
  live: string;
};

export const themes: Record<ThemeName, ThemeColors> = {
  light: {
    bg: "#F9F2E2",
    card: "#FFFBF2",
    text: "#183341",
    heading: "#183341",
    muted: "#55666E",
    accent: "#3D5A7E",
    onAccent: "#F9F2E2",
    border: "#DFD1B4",
    hairline: "#A8895E",
    softGold: "#D9C79A",
    danger: "#A3332B",
    live: "#E5484D",
  },
  dark: {
    bg: "#183341",
    card: "#1E3D4D",
    text: "#F9F2E2",
    heading: "#F9F2E2",
    muted: "#B9C3C5",
    accent: "#D9C79A",
    onAccent: "#183341",
    border: "#36586A",
    hairline: "#A8895E",
    softGold: "#D9C79A",
    danger: "#FF9A8F",
    live: "#E5484D",
  },
};

// Flat export of the dark theme (matches mobile's `colors` default).
export const colors: ThemeColors = themes.dark;