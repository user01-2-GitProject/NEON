/* Network dashboard snapshot — the numbers behind /dashboard.
   Listening figures are a dated snapshot, not a live pull: platform
   statistics are refreshed by hand, and the dates travel with the data
   so the page never presents a stale number as a current one.

   Sources: Apple Podcasts Connect all-time plays and hours listened
   through November 8, 2026. Episode counts and latest episodes read
   from the shows' own RSS feeds on November 15, 2026 — except
   4 Season Parenting, read from its live feed on November 17, 2026
   (two episodes: the Please Touch Museum pair). A venue that
   has not reported yet is null here and renders as "not yet reported"
   — never estimated, never invented. */

export const STATS_UPDATED = 'November 15, 2026'
export const APPLE_STATS_THROUGH = 'November 8, 2026'

export const APPLE_CHANNEL_URL =
  'https://podcasts.apple.com/us/channel/n-e-o-network/id6833199047'

export const YOUTUBE_PODCASTS_URL =
  'https://www.youtube.com/@N.E.O.Network/podcasts'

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
    slug: 'rarely-make-history',
    name: 'Rarely Make History',
    episodes: 3,
    latestTitle: 'Rarely Make History: Mata Hari (1876–1917)',
    latestDate: 'Sun, Nov 15, 2026',
    applePlays: null,
    appleHours: null,
    appleUrl: 'https://podcasts.apple.com/us/podcast/rarely-make-history/id6833573897',
    spotifyUrl: 'https://open.spotify.com/show/0fxjAdUBADH1LRcFdNBZEh',
    youtubeUrl: 'https://www.youtube.com/playlist?list=PLWpMsB68g88s',
    tuneinSessions: null,
    tuneinHours: null,
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/rarely-make-history/feed.xml',
  },
  {
    // Never Hurt a Fly (new show, replaces Unsuspected Killers): the
    // feed is live; episode count and latest episode come from it on
    // the dashboard. No listings verified yet, so those stay null —
    // never invent them.
    slug: 'never-hurt-a-fly',
    name: 'Never Hurt a Fly',
    episodes: null,
    latestTitle: null,
    latestDate: null,
    applePlays: null,
    appleHours: null,
    appleUrl: null,
    spotifyUrl: null,
    youtubeUrl: null,
    tuneinSessions: null,
    tuneinHours: null,
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/never-hurt-a-fly/feed.xml',
  },
  {
    slug: 'district-daily-dose',
    name: 'District Daily Dose',
    episodes: 27,
    latestTitle:
      'District Daily Dose: Redskins Escape; Bullets Face Houston',
    latestDate: 'Sun, Nov 15, 2026',
    applePlays: 25,
    appleHours: 2,
    appleUrl: 'https://podcasts.apple.com/us/podcast/id6827358088',
    spotifyUrl: 'https://open.spotify.com/show/3c8Q8kUbdZFuAFkB1UBix7',
    youtubeUrl: YOUTUBE_PODCASTS_URL,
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
    youtubeUrl: YOUTUBE_PODCASTS_URL,
    tuneinSessions: null,
    tuneinHours: null,
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/501-diamond-hands/feed.xml',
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
  {
    // 4 Season Parenting (item 64): Apple has not reported figures yet,
    // so plays/hours are null and render as "Not yet reported". No
    // per-show Spotify link verified yet, so that is null too. The
    // feed is the site-domain URL (Vercel rewrite proxies the same
    // pawating bytes — same ETag, verified live 2026-11-27): the
    // pawating URL must not be used here, the live CSP is
    // connect-src 'self', so a cross-origin fetch is blocked and the
    // episode list never loads. Keep in step with App.tsx SHOWS —
    // show-table.test.ts fails if the two disagree.
    slug: 'four-season-parenting',
    name: '4 Season Parenting',
    episodes: 2,
    latestTitle: 'Please Touch Museum — The Mom\'s Show',
    latestDate: 'Tue, Nov 17, 2026',
    applePlays: null,
    appleHours: null,
    appleUrl: 'https://podcasts.apple.com/us/podcast/id6835707473',
    spotifyUrl: null,
    youtubeUrl: YOUTUBE_PODCASTS_URL,
    tuneinSessions: null,
    tuneinHours: null,
    feedUrl: 'https://www.needlesslyengineeredonlinenetwork.com/four-season-parenting/feed.xml',
  },
]
