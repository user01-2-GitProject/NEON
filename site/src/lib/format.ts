/* Pure helpers, extracted from App.tsx so they can be tested without a
   browser. No DOM or React here — only strings, numbers, dates and URLs,
   which is what keeps these safe to run under node:test. */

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

/* Feed media URLs: episode art and audio come from the shows' own RSS
   feeds, but the page renders them straight into <img>/<audio> src
   attributes — so a bad or compromised feed entry could point a
   visitor's browser at an arbitrary third-party host (tracking pixel,
   unwanted request). Only the network's own hosts may supply media;
   anything else renders as absent, never as a remote load. */
const MEDIA_HOSTS = new Set([
  'www.needlesslyengineeredonlinenetwork.com',
  'needlesslyengineeredonlinenetwork.com',
  'neon.pawating.com',
])

export function isNetworkMediaUrl(value: string | null): boolean {
  if (!value) return false
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  return url.protocol === 'https:' && MEDIA_HOSTS.has(url.hostname)
}

/* Outbound-click destinations (Compass funnel): one named spelling for
   each exit. The Dashboard and About page hardcode the same strings the
   SubscribeRow and social links derive via slugify — a typo in a
   hardcoded literal silently splits the funnel, so those sites use
   these constants instead (a misspelled name fails the build). */
export const OUTBOUND_DESTINATION = {
  applePodcasts: 'apple-podcasts',
  appleChannel: 'apple-channel',
  spotify: 'spotify',
  youtube: 'youtube',
  rssFeed: 'rss-feed',
  email: 'email',
  sms: 'sms',
} as const

export function slugify(label: string): string {
  return label.toLowerCase().split(' ').join('-')
}
