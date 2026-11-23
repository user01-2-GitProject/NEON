/* Wiring tests for the show pages in site/shows — the half of the
   "Adding a show" checklist (site/README.md) that no other test pins.
   show-table.test.ts pins the SHOWS table against the dashboard
   snapshot; these tests pin each show page against the files that make
   it reachable: its own metadata, the Vite entry that builds it, the
   Vercel rewrite that serves its feed, and the sitemap entry that tells
   search engines about it. A show page is usually born by copying
   another one, so every assertion here is a copy-paste miss that would
   otherwise fail silently — a stale canonical, a missing build entry, a
   404ing feed URL, an unlisted page.
   Slugs come from the directories under site/shows, not from the SHOWS
   table: a page with no wiring is the failure this file catches. (A
   SHOWS entry with no page is still unpinned — SHOWS lives in App.tsx
   and the PR #96 extraction closed unmerged.) Run with `npm test` —
   Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SITE_URL = 'https://www.needlesslyengineeredonlinenetwork.com'

function showSlugs(): string[] {
  return readdirSync(join(SITE_ROOT, 'shows'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

function pageUrl(slug: string): string {
  return `${SITE_URL}/shows/${slug}/`
}

describe('show pages', () => {
  it('exist — at least one show directory, each with its own index.html', () => {
    const slugs = showSlugs()
    assert.ok(slugs.length > 0, 'no show directories under site/shows')
    for (const slug of slugs) {
      assert.ok(
        existsSync(join(SITE_ROOT, 'shows', slug, 'index.html')),
        `${slug}: no shows/${slug}/index.html`,
      )
    }
  })

  it('name their own page in canonical, Open Graph and JSON-LD', () => {
    for (const slug of showSlugs()) {
      const html = readFileSync(join(SITE_ROOT, 'shows', slug, 'index.html'), 'utf8')
      const url = pageUrl(slug)
      assert.ok(html.includes(`rel="canonical" href="${url}"`), `${slug}: canonical is not its own page`)
      assert.ok(html.includes(`property="og:url" content="${url}"`), `${slug}: og:url is not its own page`)
      assert.ok(html.includes(`"url": "${url}"`), `${slug}: JSON-LD url is not its own page`)
      assert.ok(html.includes(`/${slug}/feed.xml`), `${slug}: JSON-LD webFeed is not its own feed`)
    }
  })

  it('are built — every show page is a Vite entry point', () => {
    const config = readFileSync(join(SITE_ROOT, 'vite.config.ts'), 'utf8')
    for (const slug of showSlugs()) {
      assert.ok(config.includes(`shows/${slug}/index.html`), `${slug}: vite.config.ts has no entry for the page`)
    }
  })

  it('serve their feed — every show slug has a Vercel rewrite', () => {
    const vercel = JSON.parse(readFileSync(join(SITE_ROOT, 'vercel.json'), 'utf8')) as {
      rewrites: { source: string }[]
    }
    const sources = vercel.rewrites.map((rewrite) => rewrite.source)
    for (const slug of showSlugs()) {
      assert.ok(sources.includes(`/${slug}/:path*`), `${slug}: vercel.json has no /${slug}/:path* rewrite`)
    }
  })

  it('are listed — every show page is in the sitemap', () => {
    const sitemap = readFileSync(join(SITE_ROOT, 'public', 'sitemap.xml'), 'utf8')
    for (const slug of showSlugs()) {
      assert.ok(sitemap.includes(`<loc>${pageUrl(slug)}</loc>`), `${slug}: sitemap.xml has no entry for the page`)
    }
  })
})
