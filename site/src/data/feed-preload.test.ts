/* Feed preloads are hand-copied URLs with a "must match" contract and no
   net: the homepage and the dashboard each preload all six feeds, and
   every show page preloads its own feed — but the hrefs live in static
   HTML, copied from the feed URLs in App.tsx SHOWS and src/data/stats.ts.
   A new show added to SHOWS without its preload line waits on the JS
   bundle (the slowness Bolt fixed); a renamed feed leaves a preload
   fetching a 404; a preload without crossorigin downloads the feed
   twice. The comments in the HTML files state the contract; these tests
   enforce it, from both sides. Only <link> preloads are read here — the
   JSON-LD webFeed on the show pages uses the pawating host and is not a
   fetch, so a naive feed.xml grep would pin the wrong host. Run with
   `npm test`. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/* Every feed URL the site fetches: the SHOWS table (App.tsx) and the
   dashboard snapshot (stats.ts). A null feed is skipped — nothing is
   fetched, so nothing needs preloading. */
function fetchedFeeds(): Set<string> {
  const app = readFileSync(join(SITE_ROOT, 'src', 'App.tsx'), 'utf8')
  const stats = readFileSync(join(SITE_ROOT, 'src', 'data', 'stats.ts'), 'utf8')
  const urls = [
    ...app.matchAll(/feed:\s*'([^']+)'/g),
    ...stats.matchAll(/feedUrl:\s*'([^']+)'/g),
  ].map((m) => m[1])
  assert.ok(urls.length > 0, 'no feed URLs found — the extraction regex is stale')
  return new Set(urls)
}

function feedPreloads(html: string, label: string): string[] {
  const tags = [...html.matchAll(/<link rel="preload" as="fetch"[^>]*>/g)].map((m) => m[0])
  for (const tag of tags) {
    assert.ok(
      tag.includes('crossorigin'),
      `${label}: ${tag} has no crossorigin — the browser downloads the feed twice`,
    )
  }
  return tags.map((tag) => {
    const href = tag.match(/href="([^"]+)"/)?.[1]
    assert.ok(href, `${label}: feed preload has no href: ${tag}`)
    return href
  })
}

function showSlugs(): string[] {
  return readdirSync(join(SITE_ROOT, 'shows'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

describe('Feed preloads', () => {
  it('preload every fetched feed on the homepage and the dashboard', () => {
    const fetched = fetchedFeeds()
    for (const page of ['index.html', join('dashboard', 'index.html')]) {
      const preloaded = feedPreloads(readFileSync(join(SITE_ROOT, page), 'utf8'), page)
      assert.ok(preloaded.length > 0, `${page}: no feed preloads found — the extraction regex is stale`)
      for (const url of fetched) {
        assert.ok(
          preloaded.includes(url),
          `${page}: ${url} is fetched but not preloaded — it waits on the JS bundle`,
        )
      }
    }
  })

  it('preload no feed the site does not fetch', () => {
    const fetched = fetchedFeeds()
    for (const page of ['index.html', join('dashboard', 'index.html')]) {
      const preloaded = feedPreloads(readFileSync(join(SITE_ROOT, page), 'utf8'), page)
      assert.deepEqual(
        [...preloaded].sort(),
        [...fetched].sort(),
        `${page}: preloads must be exactly the fetched feeds — a stale preload fetches a dead URL`,
      )
    }
  })

  it('preload exactly its own feed on every show page', () => {
    const fetched = fetchedFeeds()
    for (const slug of showSlugs()) {
      const html = readFileSync(join(SITE_ROOT, 'shows', slug, 'index.html'), 'utf8')
      const preloaded = feedPreloads(html, `shows/${slug}/index.html`)
      const expected = [...fetched].filter((url) => new URL(url).pathname === `/${slug}/feed.xml`)
      assert.deepEqual(
        preloaded,
        expected,
        `${slug}: show page must preload exactly its own feed (none, when its SHOWS feed is null)`,
      )
    }
  })
})
