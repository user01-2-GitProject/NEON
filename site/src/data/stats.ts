/* Network dashboard snapshot — the numbers behind /dashboard.
   Listening figures are a dated snapshot, not a live pull: platform
   statistics are refreshed by hand, and the dates travel with the data
   so the page never presents a stale number as a current one.

   Sources: Apple Podcasts Connect all-time plays and hours listened
   through November 8, 2026. Episode counts and latest episodes read
   from the shows' own RSS feeds on November 12, 2026. A venue that
   has not reported yet is null here and renders as "not yet reported"
   — never estimated, never invented. */

export const STATS_UPDATED = 'November 12, 2026'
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
  tuneinUrl: string | null
  feedUrl: string | null
}

export const SHOW_STATS: ShowStats[] = [
  {
    slug: 'district-daily-dose',
    name: 'District Daily Dose',
    episodes: 24,
    latestTitle:
      'District Daily Dose: Redskins at the Giants, Bullets Collapse Late, Capitals Visit New Jersey',
    latestDate: 'Thu, Nov 12, 2026',
    applePlays: 25,
    appleHours: 2,
    appleUrl: 'https://podcasts.apple.com/us/podcast/id6827358088',
    spotifyUrl: 'https://open.spotify.com/show/3c8Q8kUbdZFuAFkB1UBix7',
    youtubeUrl: 'https://www.youtube.com/@N.E.O.Network/podcasts',
    tuneinUrl: 'https://tunein.com/podcasts/District-Daily-Dose-p4868255/',
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/district-daily-dose/feed.xml',
  },
  {
    slug: '501-diamond-hands',
    name: '5:01 Diamond Hands',
    episodes: 26,
    latestTitle: '5:01 Diamond Hands: Nvidia, Minus Jensen Huang',
    latestDate: 'Thu, Nov 12, 2026',
    applePlays: 35,
    appleHours: 4,
    appleUrl: 'https://podcasts.apple.com/us/podcast/id6827358038',
    spotifyUrl: 'https://open.spotify.com/show/0MugbNv6sHYt2n7ju9MCqa',
    youtubeUrl: 'https://www.youtube.com/@N.E.O.Network/podcasts',
    tuneinUrl: 'https://tunein.com/podcasts/501-Diamond-Hands-p4868256/',
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/501-diamond-hands/feed.xml',
  },
  {
    slug: 'unsuspected-killers',
    name: 'Unsuspected Killers',
    episodes: 2,
    latestTitle: 'Unsuspected Killers: The Borden Murders',
    latestDate: 'Sat, Nov 7, 2026',
    applePlays: null,
    appleHours: null,
    appleUrl: 'https://podcasts.apple.com/us/podcast/unsuspected-killers/id6833153199',
    spotifyUrl: 'https://open.spotify.com/show/3Ip2SHWNetCsYmkmjhGKqx',
    youtubeUrl: 'https://www.youtube.com/playlist?list=PLDrhTIa2lLuI',
    tuneinUrl: 'https://tunein.com/podcasts/True-Crime/Unsuspected-Killers-p4868257/',
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/unsuspected-killers/feed.xml',
  },
  {
    slug: 'rarely-make-history',
    name: 'Rarely Make History',
    episodes: 1,
    latestTitle: 'Rarely Make History: Cleopatra VII (69–30 BC)',
    latestDate: 'Tue, Nov 10, 2026',
    applePlays: null,
    appleHours: null,
    appleUrl: 'https://podcasts.apple.com/us/podcast/rarely-make-history/id6833573897',
    spotifyUrl: 'https://open.spotify.com/show/0fxjAdUBADH1LRcFdNBZEh',
    youtubeUrl: 'https://www.youtube.com/@N.E.O.Network/podcasts',
    tuneinUrl: 'https://tunein.com/podcasts/Arts--Culture-Podcasts/Rarely-Make-History-p4868258/',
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
    tuneinUrl: 'https://tunein.com/radio/The-Going-Rate-p4868263/',
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/the-going-rate/feed.xml',
  },
]
