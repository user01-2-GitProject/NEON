/* Network dashboard snapshot — the numbers behind /dashboard.
   Listening figures are a dated snapshot, not a live pull: platform
   statistics are refreshed by hand, and the dates travel with the data
   so the page never presents a stale number as a current one.

   Sources: Apple Podcasts Connect all-time plays and hours listened
   through November 8, 2026. Episode counts and latest episodes read
   from the shows' own RSS feeds on November 10, 2026. A venue that
   has not reported yet is null here and renders as "not yet reported"
   — never estimated, never invented. */

export const STATS_UPDATED = 'November 10, 2026'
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
  youtubeUrl: string
  feedUrl: string | null
}

export const SHOW_STATS: ShowStats[] = [
  {
    slug: 'district-daily-dose',
    name: 'District Daily Dose',
    episodes: 22,
    latestTitle:
      'District Daily Dose: Deadline Day Goes Quiet in Ashburn, Caps Draw Ersson Tonight in Ottawa',
    latestDate: 'Tue, Nov 10, 2026',
    applePlays: 25,
    appleHours: 2,
    appleUrl: 'https://podcasts.apple.com/us/podcast/id6827358088',
    spotifyUrl: 'https://open.spotify.com/show/3c8Q8kUbdZFuAFkB1UBix7',
    youtubeUrl: 'https://www.youtube.com/@N.E.O.Network/podcasts',
    feedUrl: 'https://neon.pawating.com/district-daily-dose/feed.xml',
  },
  {
    slug: '501-diamond-hands',
    name: '5:01 Diamond Hands',
    episodes: 23,
    latestTitle: 'The Medicine and the Disease',
    latestDate: 'Tue, Nov 10, 2026',
    applePlays: 35,
    appleHours: 4,
    appleUrl: 'https://podcasts.apple.com/us/podcast/id6827358038',
    spotifyUrl: 'https://open.spotify.com/show/0MugbNv6sHYt2n7ju9MCqa',
    youtubeUrl: 'https://www.youtube.com/@N.E.O.Network/podcasts',
    feedUrl: 'https://neon.pawating.com/501-diamond-hands/feed.xml',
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
    feedUrl: 'https://neon.pawating.com/unsuspected-killers/feed.xml',
  },
  {
    slug: 'rarely-make-history',
    name: 'Rarely Make History',
    episodes: 2,
    latestTitle: 'Rarely Make History: Sister Rosetta Tharpe (1915–1973)',
    latestDate: 'Wed, Nov 11, 2026',
    applePlays: null,
    appleHours: null,
    appleUrl: 'https://podcasts.apple.com/us/podcast/rarely-make-history/id6833573897',
    spotifyUrl: 'https://open.spotify.com/show/0fxjAdUBADH1LRcFdNBZEh',
    youtubeUrl: 'https://www.youtube.com/@N.E.O.Network/podcasts',
    feedUrl: 'https://neon.pawating.com/rarely-make-history/feed.xml',
  },
]
