/* The show table — one entry per show page (/shows/<slug>/) and home
   card. The dashboard snapshot in ./stats duplicates this table's
   slug, name, feed, Apple, Spotify and YouTube facts by hand; the
   tests in ./shows.test.ts pin the agreement, so a hand edit that
   updates one table and not the other fails there instead of shipping
   a show page and a dashboard that disagree. */

import { YOUTUBE_PODCASTS_URL } from './stats.ts'

export const SHOWS = [
  {
    slug: 'district-daily-dose',
    name: 'District Daily Dose',
    schedule: 'Daily at 8:00 AM ET',
    hosts: 'Sonny and Coach',
    description: 'A daily, numbers-forward briefing on Washington, D.C. football, basketball, hockey, and baseball.',
    details: [
      'District Daily Dose gives Washington sports fans a verified morning briefing across the city’s football, basketball, hockey, and baseball teams. Sonny and Coach cover the day’s slate, the numbers behind each story, and the arguments fans will be having next.',
      'New editions arrive daily at 8:00 AM ET. The show stays focused on D.C. sports, avoids private-life speculation, and treats betting lines as information rather than advice.',
    ],
    art: 'https://www.needlesslyengineeredonlinenetwork.com/district-daily-dose/cover.jpg',
    feed: 'https://www.needlesslyengineeredonlinenetwork.com/district-daily-dose/feed.xml',
    page: 'https://www.needlesslyengineeredonlinenetwork.com/shows/district-daily-dose/',
    apple: 'https://podcasts.apple.com/us/podcast/id6827358088',
    spotify: 'https://open.spotify.com/show/3c8Q8kUbdZFuAFkB1UBix7',
    youtube: YOUTUBE_PODCASTS_URL,
    tunein: 'https://tunein.com/podcasts/District-Daily-Dose-p4868255/',
    tuneinId: 'p4868255',
  },
  {
    slug: '501-diamond-hands',
    name: '5:01 Diamond Hands',
    schedule: 'Weekdays at 5:01 AM and 5:01 PM ET',
    hosts: "Sterling, with Dee's Culture Scan",
    description: 'A twice-daily markets show about investing, business, market mechanics, and meme culture.',
    details: [
      '5:01 Diamond Hands follows the markets before the opening bell and after the closing bell. Sterling and Dee cover the numbers, the day’s defining story, market mechanics, business, winners and losers, and the culture moving alongside the tape.',
      'Every weekday includes a 5:01 AM and 5:01 PM ET edition under one shared episode count. Meme Stock Watch remains a recurring part of the show, and GameStop is one of the meme stocks it covers. The program explains markets and does not provide financial advice.',
    ],
    art: 'https://www.needlesslyengineeredonlinenetwork.com/501-diamond-hands/show-cover-ape.jpg',
    feed: 'https://www.needlesslyengineeredonlinenetwork.com/501-diamond-hands/feed.xml',
    page: 'https://www.needlesslyengineeredonlinenetwork.com/shows/501-diamond-hands/',
    apple: 'https://podcasts.apple.com/us/podcast/id6827358038',
    spotify: 'https://open.spotify.com/show/0MugbNv6sHYt2n7ju9MCqa',
    youtube: YOUTUBE_PODCASTS_URL,
    tunein: 'https://tunein.com/podcasts/501-Diamond-Hands-p4868256/',
    tuneinId: 'p4868256',
  },
  {
    slug: 'unsuspected-killers',
    name: 'Unsuspected Killers',
    schedule: 'Saturdays at 8:00 PM ET',
    hosts: 'Nicole',
    description: 'NEON’s weekly true-crime show. Each episode tells one case from the record: the victim’s life first, then the crime and the investigation in order, then the turn nobody saw coming.',
    details: [
      'Unsuspected Killers is NEON’s weekly true-crime show. Each episode tells one case from the record: the victim’s life first, then the crime and the investigation in time order, then the turn nobody saw coming — the killer was someone no one suspected.',
      'New episodes arrive Saturdays at 8:00 PM ET, narrated by Nicole. The show is told from the record — the victim’s life, the investigation as it unfolded, and where the case ended — with no invented scenes or dialogue.',
    ],
    art: 'https://www.needlesslyengineeredonlinenetwork.com/unsuspected-killers/show-cover-uk.jpg',
    feed: 'https://www.needlesslyengineeredonlinenetwork.com/unsuspected-killers/feed.xml',
    page: 'https://www.needlesslyengineeredonlinenetwork.com/shows/unsuspected-killers/',
    apple: 'https://podcasts.apple.com/us/podcast/unsuspected-killers/id6833153199',
    spotify: 'https://open.spotify.com/show/3Ip2SHWNetCsYmkmjhGKqx',
    youtube: 'https://www.youtube.com/playlist?list=PLDrhTIa2lLuI',
    tunein: 'https://tunein.com/podcasts/True-Crime/Unsuspected-Killers-p4868257/',
    tuneinId: 'p4868257',
  },
  {
    slug: 'rarely-make-history',
    name: 'Rarely Make History',
    schedule: 'Saturdays and Sundays at noon ET',
    hosts: 'Cleo and Sabrina',
    description: 'A weekend history show about the women whose choices, work, and resistance changed the world.',
    details: [
      'Rarely Make History tells the stories of women who shaped history, including people whose influence has been minimized, misunderstood, or left out of familiar accounts.',
      'Inspired by the idea that well-behaved women seldom make history, each weekend noon edition centers a woman, a moment, and the wider world that made her actions matter. Cleo tells each story; Sabrina asks the questions the audience is asking.',
    ],
    art: 'https://www.needlesslyengineeredonlinenetwork.com/rarely-make-history/show-cover.jpg',
    // Feed went live 2026-11-10 (Episode 1, Cleopatra VII) — EpisodeList
    // reads it automatically now that feed is set.
    feed: 'https://www.needlesslyengineeredonlinenetwork.com/rarely-make-history/feed.xml',
    page: 'https://www.needlesslyengineeredonlinenetwork.com/shows/rarely-make-history/',
    apple: 'https://podcasts.apple.com/us/podcast/rarely-make-history/id6833573897',
    spotify: 'https://open.spotify.com/show/0fxjAdUBADH1LRcFdNBZEh',
    youtube: 'https://www.youtube.com/playlist?list=PLWpMsB68g88s',
    tunein: 'https://tunein.com/podcasts/Arts--Culture-Podcasts/Rarely-Make-History-p4868258/',
    tuneinId: 'p4868258',
  },
  {
    slug: 'the-going-rate',
    name: 'The Going Rate',
    schedule: 'Now live — first episodes in the library',
    hosts: 'Rusty',
    description: 'Comparing everyday prices coast to coast — what the basket of ordinary life actually costs where you live.',
    details: [
      'The Going Rate prices the same basket of common items — a gallon of regular gas, a pack of Marlboros, a gallon of milk, a dozen eggs, ground beef, bananas, bread, beer, coffee, and a two-liter of Coke — in places spread across the country, with New York, Chicago, and Los Angeles in every list as the reference points.',
      'Each episode also walks a tight cluster of neighboring states item by item and closes with a regional purchase: the signature local buy, priced. Every price is sourced and dated; a price that cannot be sourced does not air. The show launched on November 12, 2026, with its first episodes in the library.',
    ],
    art: 'https://www.needlesslyengineeredonlinenetwork.com/the-going-rate/cover.jpg',
    feed: 'https://www.needlesslyengineeredonlinenetwork.com/the-going-rate/feed.xml',
    page: 'https://www.needlesslyengineeredonlinenetwork.com/shows/the-going-rate/',
    apple: 'https://podcasts.apple.com/us/podcast/the-going-rate/id6834241104',
    spotify: 'https://open.spotify.com/show/1H6g9osyrcxHQga5DUQTy5',
    youtube: 'https://www.youtube.com/playlist?list=PLIzAycd0nZoU',
    tunein: 'https://tunein.com/radio/The-Going-Rate-p4868263/',
    tuneinId: 'p4868263',
  },
] as const

export type Show = (typeof SHOWS)[number]
