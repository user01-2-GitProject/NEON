import { themes, type ThemeColors, type ThemeName } from "../../shared/brand";

export { brand, themes, type ThemeColors, type ThemeName } from "../../shared/brand";

export type ThemePreference = ThemeName | "system";

export const colors: ThemeColors = themes.dark;

export const THEME_STORAGE_KEY = "neon_theme";

export function normalizePreference(value: unknown): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function themeFor(preference: ThemePreference, system: ThemeName | null | undefined): ThemeName {
  return preference === "system" ? (system === "light" ? "light" : "dark") : preference;
}
