/* Behavior tests for the show table in ./shows and its agreement with
   the dashboard snapshot in ./stats. The two tables are maintained by
   hand and duplicate the same facts — slug, name, feed, Apple, Spotify,
   YouTube — so a typo in one ships as a show page and a dashboard that
   disagree: the dashboard's "Listen →" goes somewhere the show page
   doesn't, or the show page reads a feed the dashboard doesn't link.
   These tests pin the agreement, so a hand edit fails here, not live.
   Run with `npm test` — Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { SHOWS } from './shows.ts'
import { SHOW_STATS } from './stats.ts'
import { isNetworkMediaUrl } from '../lib/format.ts'

function assertHttpsUrl(url: string, label: string): void {
  assert.equal(new URL(url).protocol, 'https:', `${label} must be an https URL: ${url}`)
}

describe('SHOWS', () => {
  it('has unique URL-safe slugs, one entry per show page', () => {
    const slugs = SHOWS.map((show) => show.slug)
    assert.equal(new Set(slugs).size, slugs.length, 'duplicate show slug')
    for (const slug of slugs) {
      assert.match(slug, /^[a-z0-9-]+$/, `slug is not URL-safe: ${slug}`)
    }
  })

  it('links every show over https, with network-hosted art and feed', () => {
    for (const show of SHOWS) {
      for (const [label, url] of [
        ['art', show.art],
        ['feed', show.feed],
        ['page', show.page],
        ['apple', show.apple],
        ['spotify', show.spotify],
        ['youtube', show.youtube],
        ['tunein', show.tunein],
      ] as const) {
        assertHttpsUrl(url, `${show.slug} ${label}`)
      }
      assert.equal(isNetworkMediaUrl(show.art), true, `${show.slug}: art is not a network media URL`)
      assert.equal(isNetworkMediaUrl(show.feed), true, `${show.slug}: feed is not a network media URL`)
    }
  })

  it('points its TuneIn embed at the same show as its TuneIn link', () => {
    for (const show of SHOWS) {
      assert.ok(show.tunein.includes(show.tuneinId), `${show.slug}: TuneIn link does not contain its tuneinId`)
    }
  })

  it('serves its own page at /shows/<slug>/', () => {
    for (const show of SHOWS) {
      assert.equal(
        show.page,
        `https://www.needlesslyengineeredonlinenetwork.com/shows/${show.slug}/`,
        `${show.slug}: page URL does not match its slug`,
      )
    }
  })

  it('renders every show with schedule, hosts, description and details', () => {
    for (const show of SHOWS) {
      assert.ok(show.schedule.trim(), `${show.slug}: no schedule`)
      assert.ok(show.hosts.trim(), `${show.slug}: no hosts`)
      assert.ok(show.description.trim(), `${show.slug}: no description`)
      assert.ok(show.details.length > 0, `${show.slug}: no details`)
      for (const paragraph of show.details) {
        assert.ok(paragraph.trim(), `${show.slug}: empty details paragraph`)
      }
    }
  })

  it('agrees with the dashboard snapshot on every shared fact', () => {
    /* 4 Season Parenting is dashboard-only for now (item 64): it has
       stats but no show page, so the dashboard may list more slugs
       than the show table — but every show page must have stats, and
       where both tables list a show they must agree. */
    const statsBySlug = new Map(SHOW_STATS.map((stat) => [stat.slug, stat]))
    for (const show of SHOWS) {
      const stat = statsBySlug.get(show.slug)
      assert.ok(stat, `${show.slug}: show page has no dashboard stats`)
      assert.equal(stat.name, show.name, `${show.slug}: name differs from dashboard`)
      assert.equal(stat.feedUrl, show.feed, `${show.slug}: feed differs from dashboard`)
      assert.equal(stat.appleUrl, show.apple, `${show.slug}: Apple URL differs from dashboard`)
      assert.equal(stat.spotifyUrl, show.spotify, `${show.slug}: Spotify URL differs from dashboard`)
      assert.equal(stat.youtubeUrl, show.youtube, `${show.slug}: YouTube URL differs from dashboard`)
    }
  })
})
