/* Behavior tests for the dashboard snapshot in ./stats, checked against
   the show table in ./shows. Both tables are edited by hand, so these
   tests are the net that catches a typo in one that the other would
   otherwise carry silently onto /dashboard or a show page.
   Run with `npm test` — Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { APPLE_STATS_THROUGH, SHOW_STATS, STATS_UPDATED } from './stats.ts'
import { SHOWS } from './shows.ts'

describe('dashboard snapshot agrees with the show table', () => {
  it('covers exactly the shows on the network, once each', () => {
    const showSlugs = SHOWS.map((show) => show.slug)
    const statSlugs = SHOW_STATS.map((stat) => stat.slug)
    assert.deepEqual([...statSlugs].sort(), [...showSlugs].sort())
    assert.equal(new Set(statSlugs).size, statSlugs.length)
  })

  it('matches each show name and listening/feed URL', () => {
    for (const stat of SHOW_STATS) {
      const show = SHOWS.find((candidate) => candidate.slug === stat.slug)
      assert.ok(show, `no show for stats slug ${stat.slug}`)
      assert.equal(stat.name, show.name)
      assert.equal(stat.appleUrl, show.apple)
      assert.equal(stat.spotifyUrl, show.spotify)
      assert.equal(stat.youtubeUrl, show.youtube)
      assert.equal(stat.feedUrl, show.feed)
    }
  })

  it('keeps paired figures together or both unreported', () => {
    for (const stat of SHOW_STATS) {
      assert.equal(stat.applePlays == null, stat.appleHours == null)
      assert.equal(stat.tuneinSessions == null, stat.tuneinHours == null)
      assert.equal(stat.latestTitle == null, stat.latestDate == null)
    }
  })

  it('keeps counts non-negative and links well-formed', () => {
    for (const stat of SHOW_STATS) {
      assert.ok(stat.episodes == null || (Number.isInteger(stat.episodes) && stat.episodes >= 0))
      assert.ok(stat.applePlays == null || stat.applePlays >= 0)
      assert.ok(stat.appleHours == null || stat.appleHours >= 0)
      for (const url of [stat.appleUrl, stat.spotifyUrl, stat.youtubeUrl, stat.feedUrl]) {
        assert.ok(url != null && URL.canParse(url) && url.startsWith('https://'))
      }
    }
    assert.ok(STATS_UPDATED.length > 0)
    assert.ok(APPLE_STATS_THROUGH.length > 0)
  })
})
