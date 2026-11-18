/* Behavior tests for the episode-formatting helpers in ./format.
   Run with `npm test` — Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { formatDate, formatDuration, isNetworkMediaUrl, parseDuration, truncateText } from './format.ts'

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

describe('truncateText', () => {
  it('leaves short text untouched', () => {
    assert.equal(truncateText('A short description.'), 'A short description.')
  })

  it('leaves text of exactly 280 characters untouched', () => {
    const text = 'a'.repeat(280)
    assert.equal(truncateText(text), text)
  })

  it('truncates longer text to 280 characters plus an ellipsis', () => {
    assert.equal(truncateText('a'.repeat(281)), `${'a'.repeat(280)}…`)
  })

  it('trims whitespace at the cut before adding the ellipsis', () => {
    assert.equal(truncateText(`${'a'.repeat(278)}  b`), `${'a'.repeat(278)}…`)
  })

  it('returns an empty string unchanged', () => {
    assert.equal(truncateText(''), '')
  })

  it('honours an explicit limit', () => {
    assert.equal(truncateText('abcdef', 4), 'abcd…')
  })
})
