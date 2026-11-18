/* Behavior tests for the video helpers in ./video.
   Run with `npm test` — Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import {
  playlistIdFromUrl,
  videoObjectSchema,
  youtubeNocookieEmbedUrl,
} from './video.ts'

describe('playlistIdFromUrl', () => {
  it('extracts the list id from a YouTube playlist URL', () => {
    assert.equal(
      playlistIdFromUrl('https://www.youtube.com/playlist?list=PLDrhTIa2lLuI'),
      'PLDrhTIa2lLuI',
    )
    assert.equal(
      playlistIdFromUrl('https://www.youtube.com/playlist?list=PLWpMsB68g88s'),
      'PLWpMsB68g88s',
    )
    assert.equal(
      playlistIdFromUrl('https://www.youtube.com/playlist?list=PLIzAycd0nZoU'),
      'PLIzAycd0nZoU',
    )
  })

  it('ignores extra query parameters around the list id', () => {
    assert.equal(
      playlistIdFromUrl('https://www.youtube.com/playlist?si=abc123&list=PLDrhTIa2lLuI'),
      'PLDrhTIa2lLuI',
    )
  })

  it('returns null for the channel podcasts page — not a playlist', () => {
    assert.equal(
      playlistIdFromUrl('https://www.youtube.com/@N.E.O.Network/podcasts'),
      null,
    )
  })

  it('returns null for watch URLs, other hosts, and junk', () => {
    assert.equal(playlistIdFromUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), null)
    assert.equal(playlistIdFromUrl('https://www.youtube-nocookie.com/embed/videoseries?list=PLDrhTIa2lLuI'), null)
    assert.equal(playlistIdFromUrl('https://example.com/playlist?list=PLDrhTIa2lLuI'), null)
    assert.equal(playlistIdFromUrl('https://www.youtube.com/playlist'), null)
    assert.equal(playlistIdFromUrl('https://www.youtube.com/playlist?list=not-a-playlist'), null)
    assert.equal(playlistIdFromUrl(''), null)
    assert.equal(playlistIdFromUrl(null), null)
    assert.equal(playlistIdFromUrl(undefined), null)
    assert.equal(playlistIdFromUrl('not a url at all'), null)
  })
})

describe('youtubeNocookieEmbedUrl', () => {
  it('builds a nocookie videoseries embed with the JS API on', () => {
    assert.equal(
      youtubeNocookieEmbedUrl('PLDrhTIa2lLuI'),
      'https://www.youtube-nocookie.com/embed/videoseries?list=PLDrhTIa2lLuI&enablejsapi=1&rel=0',
    )
  })

  it('never points at the cookie-setting youtube.com embed', () => {
    assert.ok(!youtubeNocookieEmbedUrl('PLDrhTIa2lLuI').includes('www.youtube.com'))
  })
})

describe('videoObjectSchema', () => {
  it('builds a VideoObject with the embed and playlist URLs', () => {
    const schema = videoObjectSchema({
      name: 'Unsuspected Killers on YouTube',
      description: 'NEON’s weekly true-crime show.',
      thumbnailUrl: 'https://www.needlesslyengineeredonlinenetwork.com/unsuspected-killers/show-cover-uk.jpg',
      contentUrl: 'https://www.youtube.com/playlist?list=PLDrhTIa2lLuI',
      embedUrl: 'https://www.youtube-nocookie.com/embed/videoseries?list=PLDrhTIa2lLuI&enablejsapi=1&rel=0',
      pageUrl: 'https://www.needlesslyengineeredonlinenetwork.com/shows/unsuspected-killers/',
    })
    assert.equal(schema['@type'], 'VideoObject')
    assert.equal(schema.name, 'Unsuspected Killers on YouTube')
    assert.equal(
      schema.embedUrl,
      'https://www.youtube-nocookie.com/embed/videoseries?list=PLDrhTIa2lLuI&enablejsapi=1&rel=0',
    )
    assert.equal(schema.contentUrl, 'https://www.youtube.com/playlist?list=PLDrhTIa2lLuI')
  })

  it('never invents an upload date for a playlist', () => {
    const schema = videoObjectSchema({
      name: 'X on YouTube',
      description: 'X.',
      thumbnailUrl: 'https://example.com/art.jpg',
      contentUrl: 'https://www.youtube.com/playlist?list=PLDrhTIa2lLuI',
      embedUrl: 'https://www.youtube-nocookie.com/embed/videoseries?list=PLDrhTIa2lLuI&enablejsapi=1&rel=0',
      pageUrl: 'https://example.com/shows/x/',
    })
    assert.ok(!('uploadDate' in schema))
  })
})
