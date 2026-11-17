/* Pure episode-formatting helpers, extracted from App.tsx so they can be
   tested without a browser. No DOM or React here — only strings, numbers
   and dates, which is what keeps these safe to run under node:test. */

export function parseDuration(raw: string | null): number | null {
  if (!raw) return null
  const text = raw.trim()
  if (!text) return null
  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(parseFloat(text))
  const parts = text.split(':').map((part) => Number(part))
  if (parts.length > 3 || parts.some((n) => Number.isNaN(n))) return null
  return parts.reduce((acc, n) => acc * 60 + n, 0)
}

export function formatDuration(secs: number | null): string | null {
  if (secs == null) return null
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`
}

export function formatDate(raw: string): string {
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return raw
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/* Episode descriptions are cut to 280 characters on show pages, with an
   ellipsis marking the cut. Whitespace at the cut is trimmed first, so
   the ellipsis never follows a stray space. */
export function truncateText(text: string, maxLength = 280): string {
  return text.length > maxLength ? `${text.slice(0, maxLength).trimEnd()}…` : text
}
