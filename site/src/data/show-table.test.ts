/* Show-table / dashboard consistency — the "Adding a show" checklist
   (site/README.md) steps 1 and 5. SHOWS in App.tsx (home cards + show
   pages) and SHOW_STATS in ./stats (/dashboard) duplicate the same
   facts by hand — slug, name, feed, Apple, Spotify, YouTube — and a
   typo in one ships as a page and a dashboard that disagree. Two such
   drifts were live on main until this test: Rarely Make History's
   dashboard YouTube pointed at the generic channel page while its show
   page linked the real playlist, and The Going Rate's Apple URL
   differed in form between the tables. SHOWS is not importable — it
   lives in App.tsx, and the PR #96 extraction closed unmerged — so
   this test reads App.tsx as text, the pattern show-pages.test.ts
   uses for vite.config.ts. The reverse is asserted too since PR #59
   landed the 4 Season Parenting show page: a dashboard row with no
   SHOWS entry is a show page that was never built. The same file also
   pins checklist steps 1 and 2 against each other: every SHOWS row
   has its shows/<slug>/index.html, and every page directory has a
   SHOWS row — a row with no page links the visitor back home (unknown
   paths fall back to it), and a page with no row is built but never
   linked. Run with `npm test`
   — Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { SHOW_STATS, YOUTUBE_PODCASTS_URL } from './stats.ts'

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

type ShowTableEntry = {
  slug: string
  name: string
  feed: string | null
  apple: string | null
  spotify: string | null
  youtube: string | null
}

/* The SHOWS table in App.tsx, read as text. One chunk per show, cut
   at the next `slug:` — every field a show carries sits between its
   own slug and the next show's. A bare identifier is only ever
   YOUTUBE_PODCASTS_URL (imported from ./stats) or the literal null —
   a show whose directory listings are not verified yet keeps nulls
   there (4 Season Parenting landed its page with Apple still in
   submission); anything else fails loudly instead of comparing an
   identifier against a URL. A null parses as null, so the agreement
   test still catches one side listing a link the other lacks. */
function showTable(): ShowTableEntry[] {
  const app = readFileSync(join(SITE_ROOT, 'src', 'App.tsx'), 'utf8')
  /* The slice anchors on the declaration and on the comment that
     follows the table — if either moves, the start assert fails
     loudly instead of parsing the wrong text. */
  const start = app.indexOf('const SHOWS: readonly Show[] = [')
  assert.ok(start >= 0, 'SHOWS table not found in App.tsx')
  const table = app.slice(start, app.indexOf('/* Feed-driven episodes', start))
  const slugs = [...table.matchAll(/slug: '([^']+)'/g)]
  assert.ok(slugs.length > 0, 'no shows found in the SHOWS table in App.tsx')
  return slugs.map((match, i) => {
    const slug = match[1]
    const chunk = table.slice(match.index, slugs[i + 1]?.index)
    const field = (name: string): string | null => {
      const found = chunk.match(new RegExp(`\\b${name}: ('([^']+)'|([A-Za-z_][A-Za-z0-9_]*))`))
      assert.ok(found, `${slug}: SHOWS entry has no ${name}`)
      if (found[2] !== undefined) return found[2]
      if (found[3] === 'null') return null
      assert.equal(found[3], 'YOUTUBE_PODCASTS_URL', `${slug}: ${name} uses an unknown identifier: ${found[3]}`)
      return YOUTUBE_PODCASTS_URL
    }
    const name = field('name')
    assert.ok(name, `${slug}: SHOWS entry has a null name`)
    return {
      slug,
      name,
      feed: field('feed'),
      apple: field('apple'),
      spotify: field('spotify'),
      youtube: field('youtube'),
    }
  })
}

describe('SHOWS and SHOW_STATS', () => {
  it('cover every show on the home page with a dashboard row', () => {
    const statsBySlug = new Map(SHOW_STATS.map((stat) => [stat.slug, stat]))
    for (const show of showTable()) {
      assert.ok(
        statsBySlug.has(show.slug),
        `${show.slug}: no SHOW_STATS row — the show never appears on /dashboard`,
      )
    }
  })

  it('cover every dashboard row with a show on the home page', () => {
    const showSlugs = new Set(showTable().map((show) => show.slug))
    for (const stat of SHOW_STATS) {
      assert.ok(
        showSlugs.has(stat.slug),
        `${stat.slug}: SHOW_STATS row with no SHOWS entry — the dashboard lists a show with no page`,
      )
    }
  })

  it('agree on the facts both tables state: name, feed, Apple, Spotify, YouTube', () => {
    const statsBySlug = new Map(SHOW_STATS.map((stat) => [stat.slug, stat]))
    for (const show of showTable()) {
      const stat = statsBySlug.get(show.slug)
      assert.ok(stat, `${show.slug}: no SHOW_STATS row`)
      assert.equal(stat.name, show.name, `${show.slug}: dashboard name disagrees with the show table`)
      assert.equal(stat.feedUrl, show.feed, `${show.slug}: dashboard feed disagrees with the show table`)
      assert.equal(stat.appleUrl, show.apple, `${show.slug}: dashboard Apple link disagrees with the show table`)
      assert.equal(stat.spotifyUrl, show.spotify, `${show.slug}: dashboard Spotify link disagrees with the show table`)
      assert.equal(stat.youtubeUrl, show.youtube, `${show.slug}: dashboard YouTube link disagrees with the show table`)
    }
  })
})

describe('SHOWS and show pages', () => {
  /* Steps 1 and 2 of the "Adding a show" checklist: a SHOWS row is what
     puts the show on the home page, and shows/<slug>/index.html is the
     document the home card links to. Neither direction was pinned
     before: show-pages.test.ts derives its slugs from the directories,
     so a SHOWS entry with no page passed the suite while the link
     silently landed back on the home page. */
  it('gives every show on the home page its own page document', () => {
    for (const show of showTable()) {
      assert.ok(
        existsSync(join(SITE_ROOT, 'shows', show.slug, 'index.html')),
        `${show.slug}: no shows/${show.slug}/index.html — the home page links to a page that was never built`,
      )
    }
  })

  it('lists every show page on the home page', () => {
    const showSlugs = new Set(showTable().map((show) => show.slug))
    const pages = readdirSync(join(SITE_ROOT, 'shows'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
    for (const slug of pages) {
      assert.ok(
        showSlugs.has(slug),
        `${slug}: shows/${slug}/ exists but has no SHOWS entry — the page is built but never linked from the home page`,
      )
    }
  })
})
