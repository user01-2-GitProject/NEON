import assert from 'node:assert/strict'
import test from 'node:test'
import { renderShowPage } from '../scripts/seo-pages.mjs'

const show = {
  title: 'Test & Show',
  description: 'A searchable show description.',
  url: 'https://www.needlesslyengineeredonlinenetwork.com/shows/test-show/',
  feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/test-show/feed.xml',
  image: 'https://example.com/show.jpg',
  episodes: [{
    title: 'Episode One',
    description: 'Episode notes.',
    datePublished: '2026-11-24T17:00:00.000Z',
    url: 'https://www.needlesslyengineeredonlinenetwork.com/shows/test-show/episodes/1/',
  }],
}

test('renders a static show page with metadata, RSS link, and crawlable episode links', () => {
  const html = renderShowPage(show, [show])
  const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1]

  assert.match(html, /<h1>Test &amp; Show<\/h1>/)
  assert.match(html, /<a href="https:\/\/www\.needlesslyengineeredonlinenetwork\.com\/test-show\/feed\.xml">Subscribe via RSS<\/a>/)
  assert.match(html, /<a href="https:\/\/www\.needlesslyengineeredonlinenetwork\.com\/shows\/test-show\/episodes\/1\/">Episode One<\/a>/)
  assert.equal(JSON.parse(jsonLd)['@type'], 'PodcastSeries')
})
