import data from "./brand.json";

export const brand = data.brand;
export type ThemeName = "light" | "dark";
export interface ThemeColors {
  bg: string; card: string; panel2: string; text: string; heading: string;
  muted: string; accent: string; onAccent: string; border: string;
  hairline: string; softGold: string; goldInk: string; danger: string; live: string;
}
export const themes: Record<ThemeName, ThemeColors> = data.themes;
