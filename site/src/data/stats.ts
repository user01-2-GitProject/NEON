/* Network dashboard snapshot — the numbers behind /dashboard.
   Listening figures are a dated snapshot, not a live pull: platform
   statistics are refreshed by hand, and the dates travel with the data
   so the page never presents a stale number as a current one.

   Sources: Apple Podcasts Connect all-time plays and hours listened
   through November 8, 2026. Episode counts and latest episodes read
   from the shows' own RSS feeds on November 15, 2026. A venue that
   has not reported yet is null here and renders as "not yet reported"
   — never estimated, never invented. */

export const STATS_UPDATED = 'November 15, 2026'
export const APPLE_STATS_THROUGH = 'November 8, 2026'

export const APPLE_CHANNEL_URL =
  'https://podcasts.apple.com/us/channel/n-e-o-network/id6833199047'

export type ShowStats = {
  slug: string
  name: string
  episodes: number | null
  latestTitle: string | null
  latestDate: string | null
  applePlays: number | null
  appleHours: number | null
  appleUrl: string | null
  spotifyUrl: string | null
  youtubeUrl: string | null
  tuneinSessions: number | null
  tuneinHours: number | null
  feedUrl: string | null
}

export const SHOW_STATS: ShowStats[] = [
  {
    slug: 'district-daily-dose',
    name: 'District Daily Dose',
    episodes: 26,
    latestTitle:
      'District Daily Dose: Redskins Respond; Capitals Get the Rematch',
    latestDate: 'Sat, Nov 14, 2026',
    applePlays: 25,
    appleHours: 2,
    appleUrl: 'https://podcasts.apple.com/us/podcast/id6827358088',
    spotifyUrl: 'https://open.spotify.com/show/3c8Q8kUbdZFuAFkB1UBix7',
    youtubeUrl: 'https://www.youtube.com/@N.E.O.Network/podcasts',
    tuneinSessions: null,
    tuneinHours: null,
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/district-daily-dose/feed.xml',
  },
  {
    slug: '501-diamond-hands',
    name: '5:01 Diamond Hands',
    episodes: 28,
    latestTitle: 'The Leadership Discount',
    latestDate: 'Fri, Nov 13, 2026',
    applePlays: 35,
    appleHours: 4,
    appleUrl: 'https://podcasts.apple.com/us/podcast/id6827358038',
    spotifyUrl: 'https://open.spotify.com/show/0MugbNv6sHYt2n7ju9MCqa',
    youtubeUrl: 'https://www.youtube.com/@N.E.O.Network/podcasts',
    tuneinSessions: null,
    tuneinHours: null,
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/501-diamond-hands/feed.xml',
  },
  {
    slug: 'unsuspected-killers',
    name: 'Unsuspected Killers',
    episodes: 3,
    latestTitle: 'The John List Murders',
    latestDate: 'Sat, Nov 14, 2026',
    applePlays: null,
    appleHours: null,
    appleUrl: 'https://podcasts.apple.com/us/podcast/unsuspected-killers/id6833153199',
    spotifyUrl: 'https://open.spotify.com/show/3Ip2SHWNetCsYmkmjhGKqx',
    youtubeUrl: 'https://www.youtube.com/playlist?list=PLDrhTIa2lLuI',
    tuneinSessions: null,
    tuneinHours: null,
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/unsuspected-killers/feed.xml',
  },
  {
    slug: 'rarely-make-history',
    name: 'Rarely Make History',
    episodes: 2,
    latestTitle: 'Rarely Make History: Joan of Arc (c. 1412–1431)',
    latestDate: 'Sat, Nov 14, 2026',
    applePlays: null,
    appleHours: null,
    appleUrl: 'https://podcasts.apple.com/us/podcast/rarely-make-history/id6833573897',
    spotifyUrl: 'https://open.spotify.com/show/0fxjAdUBADH1LRcFdNBZEh',
    youtubeUrl: 'https://www.youtube.com/@N.E.O.Network/podcasts',
    tuneinSessions: null,
    tuneinHours: null,
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/rarely-make-history/feed.xml',
  },
  {
    slug: 'the-going-rate',
    name: 'The Going Rate',
    episodes: 2,
    latestTitle: 'The Going Rate — Ohio, Indiana, and Kentucky',
    latestDate: 'Thu, Nov 12, 2026',
    applePlays: null,
    appleHours: null,
    appleUrl: 'https://podcasts.apple.com/us/podcast/the-going-rate/id6834241104',
    spotifyUrl: 'https://open.spotify.com/show/1H6g9osyrcxHQga5DUQTy5',
    youtubeUrl: 'https://www.youtube.com/playlist?list=PLIzAycd0nZoU',
    tuneinSessions: null,
    tuneinHours: null,
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/the-going-rate/feed.xml',
  },
]
