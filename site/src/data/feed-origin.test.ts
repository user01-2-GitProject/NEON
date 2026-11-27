/* Feed fetches must stay same-origin — the CSP pins connect-src to
   'self', so a fetch to the feed host (neon.pawating.com) is blocked
   in the browser and the page falls back with no episodes. 4 Season
   Parenting shipped that way: its feed URL pointed at the feed host,
   the live show page showed only the fallback, and the suite stayed
   green because no guard read the feed URLs. The same-origin URL
   works because the Vercel rewrite serves it from the feed host —
   the guard pins that too, so a removed rewrite breaks the suite
   instead of the page. Run with `npm test`. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SITE_ORIGIN = 'https://www.needlesslyengineeredonlinenetwork.com'

type VercelConfig = {
  headers: { headers: { key: string; value: string }[] }[]
  rewrites: { source: string; destination: string }[]
}

function vercel(): VercelConfig {
  return JSON.parse(readFileSync(join(SITE_ROOT, 'vercel.json'), 'utf8')) as VercelConfig
}

function csp(): string {
  const header = vercel().headers
    .flatMap((e) => e.headers)
    .find((h) => h.key === 'Content-Security-Policy')
  if (!header) throw new Error('vercel.json has no Content-Security-Policy header')
  return header.value
}

/* Every feed URL the site fetches: the SHOWS table (App.tsx) and the
   dashboard snapshot (stats.ts). */
function feedUrls(): string[] {
  const app = readFileSync(join(SITE_ROOT, 'src', 'App.tsx'), 'utf8')
  const stats = readFileSync(join(SITE_ROOT, 'src', 'data', 'stats.ts'), 'utf8')
  const urls = [
    ...app.matchAll(/feed:\s*'([^']+)'/g),
    ...stats.matchAll(/feedUrl:\s*'([^']+)'/g),
  ].map((m) => m[1])
  assert.ok(urls.length > 0, 'no feed URLs found — the extraction regex is stale')
  return urls
}

describe('Feed origin', () => {
  it('pins connect-src to self — the constraint the feed URLs must satisfy', () => {
    const connectSrc = csp().match(/connect-src ([^;]*)/)?.[1]
    assert.ok(connectSrc, 'CSP has no connect-src directive')
    assert.equal(
      connectSrc.trim(),
      "'self'",
      "connect-src must stay self-only — a feed host added here re-opens the fetch to a third party",
    )
  })

  it('fetches every feed same-origin', () => {
    for (const url of feedUrls()) {
      assert.ok(
        url.startsWith(`${SITE_ORIGIN}/`),
        `${url} is not same-origin — connect-src 'self' blocks the fetch and the page falls back with no episodes`,
      )
    }
  })

  it('serves every same-origin feed path through a rewrite', () => {
    const { rewrites } = vercel()
    for (const url of feedUrls()) {
      const path = new URL(url).pathname
      const covered = rewrites.some((r) => {
        const prefix = r.source.replace(/\/:path\*$/, '')
        return path === prefix || path.startsWith(`${prefix}/`)
      })
      assert.ok(covered, `${path} has no Vercel rewrite — the same-origin feed URL would 404`)
    }
  })
})
