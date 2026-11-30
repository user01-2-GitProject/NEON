/* Behavior tests for the episode-formatting helpers in ./format.
   Run with `npm test` — Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { COVER_ART_MAX_BYTES, formatDate, formatDuration, isAllowedCoverArtType, isNetworkMediaUrl, OUTBOUND_DESTINATION, parseDuration, slugify, truncatePlainText } from './format.ts'

describe('parseDuration', () => {
  it('parses H:MM:SS feed durations', () => {
    assert.equal(parseDuration('1:02:03'), 3723)
  })

  it('parses M:SS feed durations', () => {
    assert.equal(parseDuration('1:02'), 62)
  })

  it('parses bare seconds, rounding fractions', () => {
    assert.equal(parseDuration('45'), 45)
    assert.equal(parseDuration('90.5'), 91)
  })

  it('returns null for missing or malformed durations', () => {
    assert.equal(parseDuration(null), null)
    assert.equal(parseDuration(''), null)
    assert.equal(parseDuration('   '), null)
    assert.equal(parseDuration('abc'), null)
    assert.equal(parseDuration('1:2:3:4'), null)
  })
})

describe('formatDuration', () => {
  it('formats hours with zero-padded minutes', () => {
    assert.equal(formatDuration(3723), '1:02:03')
    assert.equal(formatDuration(3600), '1:00:00')
  })

  it('formats sub-hour durations without an hour part', () => {
    assert.equal(formatDuration(65), '1:05')
    assert.equal(formatDuration(45), '0:45')
    assert.equal(formatDuration(0), '0:00')
  })

  it('returns null when there is no duration', () => {
    assert.equal(formatDuration(null), null)
  })

  it('round-trips a feed duration string', () => {
    assert.equal(formatDuration(parseDuration('2:03:04')), '2:03:04')
  })
})

describe('formatDate', () => {
  it('formats a feed date in the site style', () => {
    assert.equal(formatDate('Sat, Nov 14, 2026'), 'Sat, Nov 14, 2026')
  })

  it('passes an unparseable date through unchanged', () => {
    assert.equal(formatDate('not a date'), 'not a date')
  })

  it('formats successive dates from one shared formatter', () => {
    /* Bolt: formatDate reuses a module-level Intl.DateTimeFormat — a
       formatter holds no per-call state, so successive dates must each
       format on their own merits, not the previous call's. */
    assert.equal(formatDate('Sat, Nov 14, 2026'), 'Sat, Nov 14, 2026')
    assert.equal(formatDate('Sun, Nov 15, 2026'), 'Sun, Nov 15, 2026')
    assert.equal(formatDate('Mon, Nov 23, 2026'), 'Mon, Nov 23, 2026')
  })
})

describe('truncatePlainText', () => {
  /* The episode-description teaser on show pages: App.tsx's stripHtml
     strips the tags (DOMParser, untestable in plain Node) and this
     helper does the rest — so a feed description that is short stays
     whole, and a long one is cut at 280 characters with an ellipsis
     and no trailing space before it. Bolt's deferred parsing (Nov 2026)
     moved the strip to render time; the cap is what keeps a long feed
     description from rendering as a wall of text. */
  it('leaves short text unchanged', () => {
    assert.equal(truncatePlainText('A short episode note.'), 'A short episode note.')
  })

  it('collapses whitespace runs and trims the ends', () => {
    assert.equal(truncatePlainText('  A note\n\nwith\ttabs  and  spaces.  '), 'A note with tabs and spaces.')
  })

  it('returns empty for blank input', () => {
    assert.equal(truncatePlainText(''), '')
    assert.equal(truncatePlainText('   \n\t  '), '')
  })

  it('leaves exactly 280 characters unchanged', () => {
    const text = 'a'.repeat(280)
    assert.equal(truncatePlainText(text), text)
  })

  it('caps longer text at 280 characters with an ellipsis', () => {
    const text = 'a'.repeat(300)
    assert.equal(truncatePlainText(text), `${'a'.repeat(280)}…`)
    assert.equal(truncatePlainText(text).length, 281)
  })

  it('trims the trailing space before the ellipsis', () => {
    const text = `${'a'.repeat(279)} ${'b'.repeat(50)}`
    assert.equal(truncatePlainText(text), `${'a'.repeat(279)}…`)
  })
})

describe('slugify', () => {
  /* The outbound-click destinations: SubscribeRow and the social icon
     links slugify the visible label, while the Dashboard and About page
     hardcode the same strings ('apple-podcasts', 'spotify', 'youtube',
     'rss-feed', 'email'). If either side drifts, one exit counts under
     two names and the funnel splits — so the mapping is pinned here. */
  it('maps every tracked label to its funnel destination', () => {
    const cases: [string, string][] = [
      ['Apple Podcasts', 'apple-podcasts'],
      ['Spotify', 'spotify'],
      ['YouTube', 'youtube'],
      ['TuneIn', 'tunein'],
      ['RSS feed', 'rss-feed'],
      ['TikTok', 'tiktok'],
      ['X', 'x'],
      ['Facebook', 'facebook'],
      ['Instagram', 'instagram'],
      ['Threads', 'threads'],
      ['Email', 'email'],
      ['Pawating', 'pawating'],
    ]
    for (const [label, destination] of cases) {
      assert.equal(slugify(label), destination, label)
    }
  })

  it('leaves an already-slugified destination unchanged', () => {
    assert.equal(slugify('apple-podcasts'), 'apple-podcasts')
    assert.equal(slugify('rss-feed'), 'rss-feed')
  })
})

describe('OUTBOUND_DESTINATION', () => {
  /* The hardcoded destinations in App.tsx use these constants, so a typo
     fails the build — but each value must still match its slugified label. */
  it('matches the slugified label for every label-derived destination', () => {
    const cases: [string, string][] = [
      ['Apple Podcasts', OUTBOUND_DESTINATION.applePodcasts],
      ['Spotify', OUTBOUND_DESTINATION.spotify],
      ['YouTube', OUTBOUND_DESTINATION.youtube],
      ['RSS feed', OUTBOUND_DESTINATION.rssFeed],
      ['Email', OUTBOUND_DESTINATION.email],
    ]
    for (const [label, destination] of cases) {
      assert.equal(slugify(label), destination, label)
    }
  })
})

describe('isNetworkMediaUrl', () => {
  it('accepts https media on the network hosts', () => {
    const mp3 =
      'https://www.needlesslyengineeredonlinenetwork.com/district-daily-dose/episodes/2026-10-21-x.mp3'
    assert.equal(isNetworkMediaUrl(mp3), true)
    assert.equal(isNetworkMediaUrl('https://neon.pawating.com/district-daily-dose/feed.xml'), true)
  })

  it('rejects anything that is not https on a network host', () => {
    for (const bad of [
      null,
      '/district-daily-dose/episodes/x.mp3',
      'http://www.needlesslyengineeredonlinenetwork.com/x.mp3',
      'https://evil.example/x.mp3',
      'https://www.needlesslyengineeredonlinenetwork.com.evil.example/x.mp3',
      'javascript:alert(1)',
      'data:image/svg+xml,<svg/>',
      'not a url',
    ]) {
      assert.equal(isNetworkMediaUrl(bad), false, bad ?? 'null')
    }
  })
})

describe('isAllowedCoverArtType', () => {
  it('admits GIF, PNG, JPEG, and WebP', () => {
    for (const type of ['image/gif', 'image/png', 'image/jpeg', 'image/webp']) {
      assert.equal(isAllowedCoverArtType(type), true, type)
    }
  })

  it('rejects SVG — a scriptable image that must never become cover art', () => {
    assert.equal(isAllowedCoverArtType('image/svg+xml'), false)
  })

  it('rejects HTML, executables, and unknown types', () => {
    for (const type of ['text/html', 'application/x-msdownload', 'application/octet-stream', '', 'image/svg']) {
      assert.equal(isAllowedCoverArtType(type), false, type || '(empty)')
    }
  })
})

describe('COVER_ART_MAX_BYTES', () => {
  it('caps uploads at 5 MB', () => {
    assert.equal(COVER_ART_MAX_BYTES, 5 * 1024 * 1024)
  })
})
