import { mkdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseFeed, renderEpisodePage, renderRobots, renderShowPage, renderSitemap, SITE_ORIGIN } from './seo-pages.mjs'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const publicRoot = resolve(root, 'public')
const generatedShows = resolve(publicRoot, 'shows')
const feedSlugs = [
  'district-daily-dose',
  '501-diamond-hands',
  'four-season-parenting',
  'rarely-make-history',
  'the-going-rate',
  'unsuspected-killers',
]

async function fetchShow(slug) {
  const url = `${SITE_ORIGIN}/${slug}/feed.xml`
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error(`Could not fetch ${url}: HTTP ${response.status}`)
  return parseFeed(await response.text(), slug)
}

async function main() {
  const shows = await Promise.all(feedSlugs.map(fetchShow))
  const episodeCount = shows.reduce((total, show) => total + show.episodes.length, 0)

  // This output directory is owned by the SEO generator.
  await rm(generatedShows, { recursive: true, force: true })
  for (const show of shows) {
    const showDirectory = resolve(generatedShows, show.slug)
    await mkdir(showDirectory, { recursive: true })
    await writeFile(resolve(showDirectory, 'index.html'), renderShowPage(show, shows))

    for (let index = 0; index < show.episodes.length; index += 1) {
      const episode = show.episodes[index]
      const episodeDirectory = resolve(showDirectory, 'episodes', String(episode.episodeNumber))
      await mkdir(episodeDirectory, { recursive: true })
      await writeFile(
        resolve(episodeDirectory, 'index.html'),
        renderEpisodePage(show, episode, {
          newer: show.episodes[index - 1],
          older: show.episodes[index + 1],
        }),
      )
    }
  }

  await writeFile(resolve(publicRoot, 'sitemap.xml'), renderSitemap(shows))
  await writeFile(resolve(publicRoot, 'robots.txt'), renderRobots())
  console.log(`Generated ${shows.length} show pages and ${episodeCount} episode pages from RSS feeds.`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
