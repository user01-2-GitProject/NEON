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

/* Bolt: one shared date formatter, not one per call. formatDate used
   to call toLocaleDateString per episode, which constructs a fresh
   Intl.DateTimeFormat on every call — fetchEpisodes calls it once per
   feed item, ~150 times for the home page's five feeds, ~59 ms of
   main-thread time in Node (150 calls: 59.40 ms fresh vs 0.34 ms
   cached, identical output). The formatter is stateless, so sharing
   one module-level instance across calls changes nothing but speed. */
const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

export function formatDate(raw: string): string {
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return raw
  return DATE_FORMAT.format(d)
}

/* Episode descriptions on show pages are teasers, not walls of text:
   collapse the feed's whitespace, then cap at 280 characters with an
   ellipsis. The cut never leaves a trailing space before the ellipsis,
   and a description already within the cap renders untouched. */
export function truncatePlainText(text: string): string {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  return collapsed.length > 280 ? `${collapsed.slice(0, 280).trimEnd()}…` : collapsed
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

/* Cover-art uploads (/upload): the only place a visitor-supplied file
   enters the app. The page's production path POSTs the file to a
   serverless function that stores it and serves it back as show art —
   so a scriptable file uploaded today becomes stored XSS in the site
   origin the day that path goes live. The allowlist is raster images
   only: GIF, PNG, JPEG, WebP. SVG is excluded deliberately — it is XML
   that can carry <script> — and the check lives here, in a pure tested
   helper, so a future edit to the page cannot widen it without the
   suite failing. The <input accept> attribute is advisory only; this
   is the enforcement. The 5 MB cap keeps one upload from exhausting
   storage or the visitor's memory. */
export const COVER_ART_MAX_BYTES = 5 * 1024 * 1024

const COVER_ART_TYPES = new Set(['image/gif', 'image/png', 'image/jpeg', 'image/webp'])

export function isAllowedCoverArtType(type: string): boolean {
  return COVER_ART_TYPES.has(type)
}

/* Outbound-click destinations (Compass funnel): one named spelling for
   each exit. SubscribeRow and the social links derive theirs from the
   visible label via slugify — rename a label and the funnel splits —
   while the Dashboard and About page use these constants instead (a
   misspelled name fails the build). */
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
