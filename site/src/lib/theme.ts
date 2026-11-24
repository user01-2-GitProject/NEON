/* Theme resolution (item 26): which theme a visitor gets on first
   paint. A stored choice wins; otherwise the OS preference decides;
   light is the default. The same rule lives in the inline <head>
   script of every page — it must run before first paint, so it cannot
   import this module. This is the single tested copy; keep the inline
   scripts in sync with it. Pure: no localStorage, no window, which is
   what keeps it runnable under node:test. */

export type Theme = 'light' | 'dark'

export function resolveTheme(stored: string | null, prefersDark: boolean): Theme {
  if (stored === 'dark' || stored === 'light') return stored
  return prefersDark ? 'dark' : 'light'
}
