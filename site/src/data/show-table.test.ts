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
   uses for vite.config.ts. The reverse is asserted too: PR #59 gave
   4 Season Parenting its show page and SHOWS entry, so the slug sets
   must now match exactly. A link a show does not have yet stays
   `null` in both tables (4 Season Parenting's Spotify), and the test
   compares null to null rather than failing on it. Run with
   `npm test` — Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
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
   YOUTUBE_PODCASTS_URL (imported from ./stats), and `null` means the
   show has no link yet; anything else fails loudly instead of
   comparing an identifier against a URL. */
function showTable(): ShowTableEntry[] {
  const app = readFileSync(join(SITE_ROOT, 'src', 'App.tsx'), 'utf8')
  const table = app.slice(app.indexOf('const SHOWS = ['), app.indexOf('] as const'))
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
    assert.ok(name, `${slug}: SHOWS entry has no name`)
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

  it('list the same shows in both tables — no dashboard-only rows', () => {
    const showSlugs = new Set(showTable().map((show) => show.slug))
    for (const stat of SHOW_STATS) {
      assert.ok(
        showSlugs.has(stat.slug),
        `${stat.slug}: SHOW_STATS row with no SHOWS entry — the show has a dashboard row but no home card or show page`,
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
