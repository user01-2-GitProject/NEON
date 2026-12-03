import assert from 'node:assert/strict'
import test from 'node:test'
import { parseFeed, renderEpisodePage, renderSitemap } from '../scripts/seo-pages.mjs'

const feed = `<?xml version="1.0"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>Test &amp; Show</title>
    <description>Show &amp; description</description>
    <itunes:image href="https://example.com/show.jpg"/>
    <item>
      <title>Episode &amp; One</title>
      <description>Notes &lt;script&gt;alert(1)&lt;/script&gt;</description>
      <pubDate>Tue, 24 Nov 2026 12:00:00 -0500</pubDate>
      <enclosure url="https://example.com/audio.mp3?a=1&amp;b=2" type="audio/mpeg"/>
      <guid>episode-one</guid>
      <itunes:duration>60.9</itunes:duration>
      <itunes:episode>1</itunes:episode>
      <itunes:image href="https://example.com/episode.jpg"/>
    </item>
  </channel>
</rss>`

test('parses a published RSS feed into show and episode data', () => {
  const show = parseFeed(feed, 'test-show')
  assert.equal(show.title, 'Test & Show')
  assert.equal(show.description, 'Show & description')
  assert.equal(show.image, 'https://example.com/show.jpg')
  assert.equal(show.episodes.length, 1)
  assert.equal(show.episodes[0].title, 'Episode & One')
  assert.equal(show.episodes[0].audioUrl, 'https://example.com/audio.mp3?a=1&b=2')
  assert.equal(show.episodes[0].episodeNumber, 1)
})

test('renders an episode as crawlable HTML with escaped notes, canonical URL, player, and PodcastEpisode JSON-LD', () => {
  const show = parseFeed(feed, 'test-show')
  const html = renderEpisodePage(show, show.episodes[0])
  const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1]

  assert.match(html, /<title>Episode &amp; One \| Test &amp; Show \| N\.E\.O\.N\.<\/title>/)
  assert.match(html, /<link rel="canonical" href="https:\/\/www\.needlesslyengineeredonlinenetwork\.com\/shows\/test-show\/episodes\/1\/"/)
  assert.match(html, /<audio controls preload="none"/)
  assert.match(html, /Notes &lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(html, /Notes <script>/)
  assert.equal(JSON.parse(jsonLd)['@type'], 'PodcastEpisode')
})

test('includes every show and episode in the XML sitemap', () => {
  const show = parseFeed(feed, 'test-show')
  const sitemap = renderSitemap([show])

  assert.match(sitemap, /https:\/\/www\.needlesslyengineeredonlinenetwork\.com\//)
  assert.match(sitemap, /https:\/\/www\.needlesslyengineeredonlinenetwork\.com\/shows\/test-show\//)
  assert.match(sitemap, /https:\/\/www\.needlesslyengineeredonlinenetwork\.com\/shows\/test-show\/episodes\/1\//)
})
