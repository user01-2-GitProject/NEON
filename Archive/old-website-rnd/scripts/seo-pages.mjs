import { XMLParser } from 'fast-xml-parser'

export const SITE_ORIGIN = 'https://www.needlesslyengineeredonlinenetwork.com'

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  trimValues: true,
})

const htmlEscape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[character])

const scriptJson = (value) => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/>/g, '\\u003e')
  .replace(/&/g, '\\u0026')

const descriptionForMeta = (value) => {
  const description = String(value).replace(/\s+/g, ' ').trim()
  return description.length > 160 ? `${description.slice(0, 157).trimEnd()}…` : description
}

const imageHref = (value) => typeof value === 'object' && value !== null ? value['@_href'] : ''

const pageUrl = (slug, episodeNumber) => `${SITE_ORIGIN}/shows/${slug}/episodes/${episodeNumber}/`

export function parseFeed(xml, slug) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`Invalid show slug: ${slug}`)
  const channel = parser.parse(xml)?.rss?.channel
  if (!channel?.title || !channel?.description) throw new Error(`Invalid RSS channel for ${slug}`)

  const episodes = [].concat(channel.item ?? []).map((item) => {
    const episodeNumber = Number(item['itunes:episode'])
    const duration = Number(item['itunes:duration'])
    const date = new Date(item.pubDate)
    const audioUrl = item.enclosure?.['@_url']
    if (!item.title || !item.description || !Number.isInteger(episodeNumber) || !Number.isFinite(duration) || Number.isNaN(date.valueOf()) || !audioUrl) {
      throw new Error(`Incomplete episode entry in ${slug} feed`)
    }
    return {
      title: item.title,
      description: item.description,
      episodeNumber,
      duration,
      datePublished: date.toISOString(),
      audioUrl,
      image: imageHref(item['itunes:image']),
      url: pageUrl(slug, episodeNumber),
    }
  }).sort((a, b) => b.datePublished.localeCompare(a.datePublished))

  if (new Set(episodes.map(({ episodeNumber }) => episodeNumber)).size !== episodes.length) {
    throw new Error(`Duplicate episode number in ${slug} feed`)
  }

  const image = imageHref(channel['itunes:image']) || episodes[0]?.image || ''
  return {
    slug,
    title: channel.title,
    description: channel.description,
    image,
    feedUrl: `${SITE_ORIGIN}/${slug}/feed.xml`,
    url: `${SITE_ORIGIN}/shows/${slug}/`,
    episodes: episodes.map((episode) => ({ ...episode, image: episode.image || image })),
  }
}

const commonHead = ({ title, description, url, image, type = 'website', jsonLd }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${htmlEscape(title)}</title>
  <meta name="description" content="${htmlEscape(descriptionForMeta(description))}">
  <link rel="canonical" href="${htmlEscape(url)}">
  <meta property="og:type" content="${type}">
  <meta property="og:site_name" content="N.E.O.N.">
  <meta property="og:title" content="${htmlEscape(title)}">
  <meta property="og:description" content="${htmlEscape(descriptionForMeta(description))}">
  <meta property="og:url" content="${htmlEscape(url)}">
  <meta property="og:image" content="${htmlEscape(image)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${htmlEscape(title)}">
  <meta name="twitter:description" content="${htmlEscape(descriptionForMeta(description))}">
  <meta name="twitter:image" content="${htmlEscape(image)}">
  <link rel="stylesheet" href="/seo.css">
  <script type="application/ld+json">${scriptJson(jsonLd)}</script>
</head>`


export function renderShowPage(show, allShows = [show]) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'PodcastSeries',
    name: show.title,
    description: show.description,
    url: show.url,
    webFeed: show.feedUrl,
    image: show.image,
    publisher: {
      '@type': 'Organization',
      name: 'Needlessly Engineered Online Network (NEON)',
      url: `${SITE_ORIGIN}/`,
    },
  }
  const episodeList = show.episodes.map((episode) => `
      <li>
        <a href="${htmlEscape(episode.url)}">${htmlEscape(episode.title)}</a>
        <time datetime="${htmlEscape(episode.datePublished)}">${htmlEscape(episode.datePublished.slice(0, 10))}</time>
        <p>${htmlEscape(episode.description)}</p>
      </li>`).join('')
  const otherShows = allShows.map((item) => `<li><a href="${htmlEscape(item.url)}">${htmlEscape(item.title)}</a></li>`).join('')
  const head = commonHead({ title: `${show.title} | N.E.O.N.`, description: show.description, url: show.url, image: show.image, jsonLd })
  return `${head}
<body>
  <header class="site-header"><a href="/">N.E.O.N. — Needlessly Engineered Online Network</a></header>
  <main class="page">
    <nav aria-label="Breadcrumb"><a href="/">Home</a> / ${htmlEscape(show.title)}</nav>
    <article>
      <img class="cover" src="${htmlEscape(show.image)}" alt="${htmlEscape(show.title)} cover art">
      <h1>${htmlEscape(show.title)}</h1>
      <p class="lede">${htmlEscape(show.description)}</p>
      <p><a href="${htmlEscape(show.feedUrl)}">Subscribe via RSS</a></p>
      <h2>Episodes</h2>
      <ol class="episode-list">${episodeList}
      </ol>
    </article>
    <nav class="network-shows" aria-label="Other NEON shows"><h2>All N.E.O.N. shows</h2><ul>${otherShows}</ul></nav>
  </main>
  <footer class="site-footer"><a href="/">N.E.O.N.</a> · Robot-made radio, stated openly.</footer>
</body>
</html>`
}

const schemaDuration = (seconds) => {
  let remaining = Math.round(seconds)
  const hours = Math.floor(remaining / 3600)
  remaining %= 3600
  const minutes = Math.floor(remaining / 60)
  const secs = remaining % 60
  return `PT${hours ? `${hours}H` : ''}${minutes ? `${minutes}M` : ''}${secs || (!hours && !minutes) ? `${secs}S` : ''}`
}

const displayDuration = (seconds) => {
  const total = Math.round(seconds)
  const minutes = Math.floor(total / 60)
  const remainder = String(total % 60).padStart(2, '0')
  return `${minutes}:${remainder}`
}

export function renderEpisodePage(show, episode, { newer, older } = {}) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'PodcastEpisode',
    name: episode.title,
    description: episode.description,
    datePublished: episode.datePublished,
    episodeNumber: episode.episodeNumber,
    url: episode.url,
    partOfSeries: { '@type': 'PodcastSeries', name: show.title, url: show.url },
    associatedMedia: {
      '@type': 'AudioObject',
      contentUrl: episode.audioUrl,
      encodingFormat: 'audio/mpeg',
      duration: schemaDuration(episode.duration),
    },
  }
  const title = `${episode.title} | ${show.title} | N.E.O.N.`
  const head = commonHead({ title, description: episode.description, url: episode.url, image: episode.image || show.image, type: 'article', jsonLd })
  const adjacent = [
    newer && `<a rel="next" href="${htmlEscape(newer.url)}">Newer: ${htmlEscape(newer.title)}</a>`,
    older && `<a rel="prev" href="${htmlEscape(older.url)}">Older: ${htmlEscape(older.title)}</a>`,
  ].filter(Boolean).join(' · ')
  return `${head}
<body>
  <header class="site-header"><a href="/">N.E.O.N. — Needlessly Engineered Online Network</a></header>
  <main class="page">
    <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="${htmlEscape(show.url)}">${htmlEscape(show.title)}</a> / Episode ${episode.episodeNumber}</nav>
    <article>
      <img class="cover" src="${htmlEscape(episode.image || show.image)}" alt="${htmlEscape(show.title)} episode artwork">
      <h1>${htmlEscape(episode.title)}</h1>
      <p class="episode-meta"><time datetime="${htmlEscape(episode.datePublished)}">${htmlEscape(episode.datePublished.slice(0, 10))}</time> · ${displayDuration(episode.duration)}</p>
      <section aria-labelledby="episode-notes"><h2 id="episode-notes">Episode notes</h2><p class="lede">${htmlEscape(episode.description)}</p></section>
      <audio controls preload="none" aria-label="Play ${htmlEscape(episode.title)}" src="${htmlEscape(episode.audioUrl)}">Your browser does not support the audio player.</audio>
      <p>From <a href="${htmlEscape(show.url)}">${htmlEscape(show.title)}</a> · <a href="${htmlEscape(show.feedUrl)}">Subscribe via RSS</a></p>
      ${adjacent ? `<nav class="adjacent-episodes" aria-label="Adjacent episodes">${adjacent}</nav>` : ''}
    </article>
  </main>
  <footer class="site-footer"><a href="/">N.E.O.N.</a> · Robot-made radio, stated openly.</footer>
</body>
</html>`
}

export function renderSitemap(shows) {
  const urls = [
    `${SITE_ORIGIN}/`,
    `${SITE_ORIGIN}/about/`,
    ...shows.flatMap((show) => [show.url, ...show.episodes.map((episode) => episode.url)]),
  ]
  const entries = [...new Set(urls)].map((url) => `  <url><loc>${htmlEscape(url)}</loc></url>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`
}

export function renderRobots() {
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`
}
