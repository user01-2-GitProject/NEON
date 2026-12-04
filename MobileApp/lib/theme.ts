// E4: the mobile half of E1's two themes, straight from BRAND.md.
// Pure helpers live here (no React Native imports) so they can be tested
// offline; theme-context.tsx owns the device preference and persistence.

import type { ThemeName as SharedThemeName, ThemeColors as SharedThemeColors } from "../../shared/tokens";
import { themes as sharedThemes, colors as sharedColors } from "../../shared/tokens";

export type ThemeName = SharedThemeName;
export type ThemePreference = ThemeName | "system";
export type ThemeColors = SharedThemeColors;

export const themes: Record<ThemeName, ThemeColors> = sharedThemes;

// Kept for screens not yet converted to useTheme(); also the safe default
// before the provider resolves the device setting.
export const colors: ThemeColors = sharedColors;

export const THEME_STORAGE_KEY = "neon_theme";

export function normalizePreference(value: unknown): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function themeFor(preference: ThemePreference, system: ThemeName | null | undefined): ThemeName {
  return preference === "system" ? (system === "light" ? "light" : "dark") : preference;
}
