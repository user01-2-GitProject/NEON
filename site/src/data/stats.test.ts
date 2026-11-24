/* Behavior tests for the dashboard snapshot in ./stats.
   The numbers are refreshed by hand, so these tests pin the
   invariants the Dashboard in App.tsx relies on when it renders
   them — a typo in a hand edit should fail here, not ship as
   "null hrs listened" or a dangling "Latest: … — " on /dashboard.
   Run with `npm test` — Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { SHOW_STATS } from './stats.ts'

function assertHttpsUrl(url: string | null, label: string): void {
  if (url == null) return
  assert.equal(new URL(url).protocol, 'https:', `${label} must be an https URL: ${url}`)
}

describe('SHOW_STATS', () => {
  it('has unique URL-safe slugs, one entry per show', () => {
    const slugs = SHOW_STATS.map((stat) => stat.slug)
    assert.equal(new Set(slugs).size, slugs.length, 'duplicate show slug')
    for (const slug of slugs) {
      assert.match(slug, /^[a-z0-9-]+$/, `slug is not URL-safe: ${slug}`)
    }
  })

  it('pairs latest title with a parseable latest date', () => {
    for (const stat of SHOW_STATS) {
      assert.equal(
        stat.latestTitle == null,
        stat.latestDate == null,
        `${stat.slug}: latest title and date must be set together`,
      )
      if (stat.latestDate != null) {
        assert.ok(
          !Number.isNaN(Date.parse(stat.latestDate)),
          `${stat.slug}: latest date does not parse: ${stat.latestDate}`,
        )
      }
      if (stat.episodes != null && stat.episodes > 0) {
        assert.ok(stat.latestTitle, `${stat.slug}: ${stat.episodes} episodes but no latest title`)
      }
    }
  })

  it('pairs plays with hours listened, on Apple and TuneIn', () => {
    for (const stat of SHOW_STATS) {
      assert.equal(
        stat.applePlays == null,
        stat.appleHours == null,
        `${stat.slug}: Apple plays and hours must be set together`,
      )
      assert.equal(
        stat.tuneinSessions == null,
        stat.tuneinHours == null,
        `${stat.slug}: TuneIn sessions and hours must be set together`,
      )
    }
  })

  it('counts episodes as a non-negative integer when known', () => {
    for (const stat of SHOW_STATS) {
      if (stat.episodes == null) continue
      assert.ok(
        Number.isInteger(stat.episodes) && stat.episodes >= 0,
        `${stat.slug}: episode count is not a non-negative integer: ${stat.episodes}`,
      )
    }
  })

  it('links out over https when a link is present', () => {
    for (const stat of SHOW_STATS) {
      assertHttpsUrl(stat.appleUrl, `${stat.slug} appleUrl`)
      assertHttpsUrl(stat.spotifyUrl, `${stat.slug} spotifyUrl`)
      assertHttpsUrl(stat.youtubeUrl, `${stat.slug} youtubeUrl`)
      assertHttpsUrl(stat.feedUrl, `${stat.slug} feedUrl`)
    }
  })
})
