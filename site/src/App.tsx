import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { BRAND_ICONS, type BrandIcon } from './lib/brandIcons'
import { EpisodePlayButton, PlayerProvider, PlayGlyph } from './Player'
import { DecoArtwork } from './DecoArtwork'
import { usePlayer } from './lib/player-context'
import type { Track } from './lib/player'
import logo from './assets/neon-logo.png'
import { SHOW_STATS, APPLE_CHANNEL_URL, YOUTUBE_PODCASTS_URL, STATS_UPDATED, APPLE_STATS_THROUGH } from './data/stats'
import { COVER_ART_MAX_BYTES, formatDate, formatDuration, isAllowedCoverArtType, isNetworkMediaUrl, OUTBOUND_DESTINATION, parseDuration, slugify, truncatePlainText } from './lib/format'
import { resolveTheme, type Theme } from './lib/theme'
import { recordEvent } from './telemetry'

const SITE_NAME = 'N E O N'
const SITE_LONG_NAME = 'Needlessly Engineered Online Network'

/* Theme (item 26): 'neon-theme' in localStorage wins; with no stored
   choice the visitor's OS preference decides on first visit. The
   matching inline script in each page's <head> applies the same choice
   before first paint, so dark visitors never see a light flash. */
const THEME_KEY = 'neon-theme'

function getStoredTheme(): string | null {
  try {
    return localStorage.getItem(THEME_KEY)
  } catch {
    return null
  }
}

function getPreferredTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyTheme(theme: Theme) {
  if (theme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark')
  } else {
    document.documentElement.removeAttribute('data-theme')
  }
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#183341' : '#f9f2e2')
}

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => resolveTheme(getStoredTheme(), getPreferredTheme() === 'dark'))
  useEffect(() => {
    applyTheme(theme)
  }, [theme])
  useEffect(() => {
    // No stored choice: follow the OS if it changes while the page is open.
    const stored = getStoredTheme()
    if (stored === 'dark' || stored === 'light') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => setTheme(event.matches ? 'dark' : 'light')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  const toggleTheme = () => {
    setTheme((current) => {
      const next: Theme = current === 'dark' ? 'light' : 'dark'
      try {
        localStorage.setItem(THEME_KEY, next)
      } catch {
        // Private mode: the choice lasts the session, not the visit.
      }
      return next
    })
  }
  return { theme, toggleTheme }
}

/* A show's directory links are nullable on purpose: a show launches
   before every listing is verified (4 Season Parenting's Apple page
   went live after its show page), and the SubscribeRow guards skip
   nulls. The feed is nullable too: a show with no feed yet (Never
   Hurt A Fly at launch) renders no episode list and no RSS link —
   EpisodeList, SubscribeRow, and the home card all guard on it.
   Show used to be the literal union (typeof SHOWS)[number] — that
   narrowed EpisodeList's show to never in the RSS fallback once
   every show had an Apple link, failing the build. */
type Show = {
  slug: string
  name: string
  schedule: string
  hosts: string
  description: string
  details: readonly string[]
  art: string
  feed: string | null
  page?: string
  apple: string | null
  spotify: string | null
  youtube: string | null
  tunein: string | null
  tuneinId: string | null
}

const SHOWS: readonly Show[] = [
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
    feed: 'https://www.needlesslyengineeredonlinenetwork.com/rarely-make-history/feed.xml',
    apple: 'https://podcasts.apple.com/us/podcast/rarely-make-history/id6833573897',
    spotify: 'https://open.spotify.com/show/0fxjAdUBADH1LRcFdNBZEh',
    youtube: 'https://www.youtube.com/playlist?list=PLWpMsB68g88s',
    tunein: 'https://tunein.com/podcasts/Arts--Culture-Podcasts/Rarely-Make-History-p4868258/',
    tuneinId: 'p4868258',
  },
  {
    slug: 'never-hurt-a-fly',
    name: 'Never Hurt a Fly',
    schedule: 'Daily',
    hosts: 'Charles',
    description: 'NEON’s true-crime show, hosted by Charles. Each episode tells one case from the record: the victim’s life first, then the crime and the investigation in order, then the turn nobody saw coming — the killer was someone who wouldn’t hurt a fly.',
    details: [
      'Never Hurt a Fly is NEON’s true-crime show, hosted by Charles. Each episode tells one case from the record: the victim’s life first, then the crime and the investigation in time order, then the turn nobody saw coming — the killer was someone everyone trusted, someone who wouldn’t hurt a fly.',
      'New episodes arrive daily, narrated by Charles. The show is told from the record — the victim’s life, the investigation as it unfolded, and where the case ended — with no invented scenes or dialogue.',
    ],
    // Air time not decided yet (Jimmy, 2026-11-25): "Daily" until it is.
    // The feed is live (first episode: The Disappearance of Kristin
    // Smart); the directory listings land here once they are verified.
    art: 'https://www.needlesslyengineeredonlinenetwork.com/never-hurt-a-fly/show-cover-never-hurt-a-fly.jpg',
    feed: 'https://www.needlesslyengineeredonlinenetwork.com/never-hurt-a-fly/feed.xml',
    apple: null,
    spotify: null,
    youtube: null,
    tunein: null,
    tuneinId: null,
  },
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
    art: 'https://www.needlesslyengineeredonlinenetwork.com/district-daily-dose/show-cover-great-falls.jpg',
    feed: 'https://www.needlesslyengineeredonlinenetwork.com/district-daily-dose/feed.xml',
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
    art: 'https://www.needlesslyengineeredonlinenetwork.com/501-diamond-hands/show-cover-dh-final.jpg',
    feed: 'https://www.needlesslyengineeredonlinenetwork.com/501-diamond-hands/feed.xml',
    apple: 'https://podcasts.apple.com/us/podcast/id6827358038',
    spotify: 'https://open.spotify.com/show/0MugbNv6sHYt2n7ju9MCqa',
    youtube: YOUTUBE_PODCASTS_URL,
    tunein: 'https://tunein.com/podcasts/501-Diamond-Hands-p4868256/',
    tuneinId: 'p4868256',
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
    apple: 'https://podcasts.apple.com/us/podcast/the-going-rate/id6834241104',
    spotify: 'https://open.spotify.com/show/1H6g9osyrcxHQga5DUQTy5',
    youtube: 'https://www.youtube.com/playlist?list=PLIzAycd0nZoU',
    tunein: 'https://tunein.com/radio/The-Going-Rate-p4868263/',
    tuneinId: 'p4868263',
  },
  {
    slug: 'four-season-parenting',
    name: '4 Season Parenting',
    schedule: 'New trips as planned',
    hosts: 'The dad and Ellen',
    description: 'A field-trip show for families with kids six to eight. Every trip is planned twice — the dad’s version, frank and fast, and the mom’s version with Ellen — and one listen covers the start, the finish, the cost, the rain plan, and the backup.',
    details: [
      '4 Season Parenting is the network’s field-trip show for families with kids six to eight. Every trip is planned twice: the dad’s version — frank and fast, safety first, every cost, bathroom and backup plan nailed down — and the mom’s version with Ellen, the same plan with every worry named and answered before the family leaves the house.',
      'The launch slate was six episodes across three trips — Elmwood Park Zoo, Please Touch Museum, and Adventure Aquarium — dad then mom for each trip, published November 16, 2026. Episodes continue as new trips are planned; the current series follows a Cooper River Park trip. Every episode delivers the start, the finish, the cost, the rain plan, and the emergency backup in one listen.',
    ],
    art: 'https://www.needlesslyengineeredonlinenetwork.com/four-season-parenting/cover.jpg',
    /* Same-origin feed URL, not the feed host: the CSP pins
       connect-src to 'self', so a neon.pawating.com fetch is blocked
       in the browser and the episode list falls back to the listen
       link with no episodes. The Vercel rewrite serves this path
       from the feed host, so the same-origin URL returns the feed. */
    feed: 'https://www.needlesslyengineeredonlinenetwork.com/four-season-parenting/feed.xml',
    page: 'https://www.needlesslyengineeredonlinenetwork.com/shows/four-season-parenting/',
    // Apple listing is live (verified 2026-11-24); Spotify and TuneIn
    // have no verified links yet, so they stay null — the SubscribeRow
    // guards skip nulls, so only the verified links render.
    apple: 'https://podcasts.apple.com/us/podcast/id6835707473',
    spotify: null,
    youtube: YOUTUBE_PODCASTS_URL,
    tunein: null,
    tuneinId: null,
  }
]

/* Feed-driven episodes: the publishing pipeline. Each show's RSS feed is
   the source of truth — publish an episode to the feed and it appears
   here with no site change. Feeds are fetched straight from
   the network's own domain, where they are served same-origin. */
type Episode = {
  title: string
  ts: number
  dateLabel: string
  durationSecs: number | null
  descriptionHtml: string
  art: string | null
  audio: string | null
}

/* A loaded feed carries its own load time: only failures were
   recorded, so a feed that loaded in 9.5s — just under the 10s
   timeout — looked identical to one that loaded in 200ms, and a feed
   that parsed to zero episodes was indistinguishable from a healthy
   one. The duration rides with the result (a cached feed reports its
   original fetch time), so the success event can say how slow the
   feed was and how many episodes it held. */
type FeedResult = { episodes: Episode[]; durationMs: number }

const feedCache = new Map<string, Promise<FeedResult>>()

/* Bolt: reuse a single DOMParser (domParser) and defer stripHtml until
   render. Feed parsing used to call stripHtml for every episode in the
   feed, but only the newest 10 ever render (show pages) and the home
   page's "Latest:" line renders no descriptions at all. Storing raw
   HTML in the cache and parsing only the 10 rendered episodes avoids
   O(feed size) DOMParser work per fetch — for a daily show the savings
   grow by one parse every day. The same instance parses the feed XML
   too: a DOMParser is not tied to one MIME type. */
const domParser = new DOMParser()

function stripHtml(html: string): string {
  const doc = domParser.parseFromString(html, 'text/html')
  return truncatePlainText(doc.body.textContent || '')
}

function childText(item: Element, tag: string): string | null {
  const el = item.getElementsByTagName(tag)[0]
  return el ? el.textContent : null
}

function childAttr(item: Element, tag: string, attr: string): string | null {
  const el = item.getElementsByTagName(tag)[0]
  return el ? el.getAttribute(attr) : null
}

/* Feed failures carry a machine-readable reason ('network', 'timeout',
   'parse', or 'http_<status>') so the failure event can say why a
   show's episodes went missing — the page falls back to a working link,
   so without the event a broken feed looks like a working page. */
class FeedLoadError extends Error {
  reason: string
  constructor(reason: string, message: string) {
    super(message)
    this.reason = reason
  }
}

/* A stalled feed must fail, not hang: fetch() has no timeout of its
   own, so without this a slow feed leaves the episode list on
   "Loading episodes…" forever — the cached promise never settles, so
   the fallback link and the feed_load_failed event never fire. Ten
   seconds is generous for a same-origin feed file; a stall past that
   is a failure, reported as 'timeout' so it reads apart from a refused
   connection ('network'). */
const FEED_TIMEOUT_MS = 10_000

function fetchEpisodes(feedUrl: string): Promise<FeedResult> {
  const cached = feedCache.get(feedUrl)
  if (cached) return cached
  const pending = (async () => {
    const startedAt = performance.now()
    let res: Response
    try {
      res = await fetch(feedUrl, { signal: AbortSignal.timeout(FEED_TIMEOUT_MS) })
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'TimeoutError') {
        throw new FeedLoadError('timeout', 'Feed fetch timed out')
      }
      throw new FeedLoadError('network', 'Feed fetch failed')
    }
    if (!res.ok) throw new FeedLoadError(`http_${res.status}`, `Feed request failed: ${res.status}`)
    const xml = await res.text()
    const doc = domParser.parseFromString(xml, 'text/xml')
    if (doc.querySelector('parsererror')) throw new FeedLoadError('parse', 'Feed parse failed')
    const episodes = Array.from(doc.querySelectorAll('item')).map((item) => {
      const pubDate = childText(item, 'pubDate') || ''
      const date = new Date(pubDate)
      /* Feed media URLs are allowlisted (format.ts): a bad feed entry
         renders as no art / no player, never a third-party load. */
      const art = childAttr(item, 'itunes:image', 'href')
      const audio = childAttr(item, 'enclosure', 'url')
      return {
        title: (childText(item, 'title') || 'Untitled episode').trim(),
        ts: Number.isNaN(date.getTime()) ? 0 : date.getTime(),
        dateLabel: formatDate(pubDate),
        durationSecs: parseDuration(childText(item, 'itunes:duration')),
        descriptionHtml: childText(item, 'description') || '',
        art: isNetworkMediaUrl(art) ? art : null,
        audio: isNetworkMediaUrl(audio) ? audio : null,
      }
    })
    episodes.sort((a, b) => b.ts - a.ts)
    return { episodes, durationMs: Math.round(performance.now() - startedAt) }
  })()
  feedCache.set(feedUrl, pending)
  return pending
}

function useEpisodes(feed: string | null, show: string) {
  const [state, setState] = useState<{ eps: Episode[] | null; failed: boolean }>({
    eps: null,
    failed: false,
  })
  useEffect(() => {
    if (!feed) return
    let alive = true
    fetchEpisodes(feed).then(
      ({ episodes, durationMs }) => {
        if (alive) {
          setState({ eps: episodes, failed: false })
          /* The success case was unmeasured: the failure event says
             when a feed breaks, this one says how slow a working feed
             is and how many episodes it held — a feed that parses to
             zero episodes is a publishing problem, not a healthy one. */
          recordEvent('feed_load', { show, durationMs, episodes: episodes.length })
        }
      },
      (err: unknown) => {
        if (!alive) return
        setState({ eps: null, failed: true })
        /* The failure is otherwise silent: the page renders a fallback
           link, so without this event the team would never know a feed
           broke in a visitor's browser. */
        recordEvent('feed_load_failed', {
          show,
          reason: err instanceof FeedLoadError ? err.reason : 'unknown',
        })
      },
    )
    return () => {
      alive = false
    }
  }, [feed, show])
  return state
}

/* One spelling for "this feed episode as a player track": the
   latest-track derivation and the episode-row button each built the
   same five-field literal, so a Track field change — or a change to
   the show-art fallback — had two places to land. The audio is a
   separate argument because both call sites already hold it narrowed
   to a string (latestTrack's find, the row's ep.audio guard). */
function episodeTrack(ep: Episode, show: Show, audio: string): Track {
  return { src: audio, title: ep.title, show: show.slug, showName: show.name, art: ep.art ?? show.art }
}

function latestTrack(eps: Episode[], show: Show): Track | null {
  const ep = eps.find((e) => e.audio)
  if (!ep || !ep.audio) return null
  return episodeTrack(ep, show, ep.audio)
}

/* "Play latest" for a show: starts its newest episode in the in-site
   player. It reads the episode list the caller already fetched, so the
   click plays at once (no fetch between the tap and play(), which
   Safari would treat as autoplay). */
function PlayLatestButton({ track }: { track: Track }) {
  const { track: current, playing, playTrack } = usePlayer()
  const active = current?.src === track.src && playing
  return (
    /* Toggle button: aria-pressed exposes the playing state, as on the
       episode-row buttons — the label alone flips Play/Pause, which
       announces the action but not the state. */
    <button
      type="button"
      className="button button--small button--primary play-latest"
      onClick={() => playTrack(track)}
      aria-label={`${active ? 'Pause' : 'Play'} the latest ${track.showName} episode: ${track.title}`}
      aria-pressed={active}
    >
      <PlayGlyph playing={active} />
      {active ? 'Pause' : 'Play latest'}
    </button>
  )
}

function LatestLine({ show }: { show: Show }) {
  const { eps } = useEpisodes(show.feed, show.slug)
  if (!eps || eps.length === 0) return null
  const latest = eps[0]
  const track = latestTrack(eps, show)
  return (
    <>
      <p className="show-latest">
        Latest: {latest.title} — {latest.dateLabel}
      </p>
      {track && <PlayLatestButton track={track} />}
    </>
  )
}

/* The "listen elsewhere" link shared by the feed-failure and
   no-episodes-yet states: Apple Podcasts when the show has a listing,
   otherwise the RSS feed. One copy, so the two states cannot drift
   apart when a listing goes live. */
function FeedFallbackLink({ show }: { show: Show }) {
  if (show.apple) {
    return (
      <a href={show.apple} onClick={() => trackOutbound(OUTBOUND_DESTINATION.applePodcasts, show.slug)}>
        Apple Podcasts →
      </a>
    )
  }
  if (!show.feed) return null
  return (
    <a href={show.feed} onClick={() => trackOutbound(OUTBOUND_DESTINATION.rssFeed, show.slug)}>
      the RSS feed →
    </a>
  )
}

function EpisodeList({ show }: { show: Show }): React.ReactElement | null {
  const { eps, failed } = useEpisodes(show.feed, show.slug)
  if (!show.feed) return null
  /* The "Play latest" track, derived once above the markup: JSX cannot
     declare variables, so this used to be an IIFE inside the loaded
     branch — the derivation hid inside the markup it fed. */
  const track = eps ? latestTrack(eps, show) : null
  return (
    <>
      <h2>Latest episodes</h2>
      {/* The loading and failure text is a live status (role="status"):
          the episode list arrives from the feed after the page renders,
          and without a live region a screen reader never announces the
          failure — the loading text just disappears when the list
          arrives. The list itself stays out of the live region so ten
          episodes don't all get read aloud on arrival. */}
      {failed ? (
        <p role="status">
          The episode list could not be loaded from the feed just now. You can still listen on{' '}
          <FeedFallbackLink show={show} />
        </p>
      ) : !eps ? (
        <p role="status">Loading episodes…</p>
      ) : eps.length === 0 ? (
        <p role="status">
          No episodes yet — the first episode is on its way. Follow the show on{' '}
          <FeedFallbackLink show={show} /> to catch it when it lands.
        </p>
      ) : (
        <div className="episodes">
          {track && <PlayLatestButton track={track} />}
          {eps.slice(0, 10).map((ep) => (
            <article key={`${ep.ts}-${ep.title}`} className="episode">
              {ep.art && <img src={ep.art} alt="" className="episode-art" loading="lazy" onError={() => trackImageError('episode-art', show.slug)} />}
              <div className="episode-body">
                <h3>{ep.title}</h3>
                <p className="episode-meta">
                  {ep.dateLabel}
                  {ep.durationSecs != null && <> · {formatDuration(ep.durationSecs)}</>}
                </p>
                {ep.descriptionHtml && <p className="episode-desc">{stripHtml(ep.descriptionHtml)}</p>}
                {ep.audio && (
                  <EpisodePlayButton
                    track={episodeTrack(ep, show, ep.audio)}
                    label={`episode: ${ep.title}`}
                  />
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  )
}

/* Outbound clicks are the conversion funnel: every listen action leaves
   the site, and nothing measured which destination a visitor chose, from
   which show. The handler runs before the browser follows the link.
   It covers EVERY exit, not just the subscribe row: the dashboard rows,
   the Apple channel links, the failed-feed fallback, and the contact
   exits (email / SMS) — an exit without this handler is invisible to
   the funnel, and the dashboard is the page that lists the most links. */
function trackOutbound(destination: string, show?: string): void {
  recordEvent('outbound_click', { destination, ...(show ? { show } : {}) })
}

/* Cover art that fails to load renders as a broken image on the card —
   episode art comes from the shows' own feeds and show art from the
   show table, so a dead file is invisible to the team until a visitor
   reports it. The kind says which art broke ('episode-art' or
   'show-art'); the URL itself is never recorded, only the show. */
function trackImageError(kind: string, show: string): void {
  recordEvent('image_error', { kind, show })
}

function SubscribeRow({ show }: { show: Show }): React.ReactElement | null {
  const links: { label: string; href: string }[] = []
  if (show.apple) links.push({ label: 'Apple Podcasts', href: show.apple })
  if (show.spotify) links.push({ label: 'Spotify', href: show.spotify })
  if (show.youtube) links.push({ label: 'YouTube', href: show.youtube })
  if (show.tunein) links.push({ label: 'TuneIn', href: show.tunein })
  if (show.feed) links.push({ label: 'RSS feed', href: show.feed })
  if (links.length === 0) return null
  return (
    <div className="subscribe-row">
      {links.map((link) => (
        <a
          key={link.label}
          href={link.href}
          className="button button--ghost button--small"
          aria-label={`${link.label} — ${show.name}`}
          onClick={() => trackOutbound(slugify(link.label), show.slug)}
        >
          {link.label}
        </a>
      ))}
    </div>
  )
}

/* Social links as the platforms' own official marks (Jimmy,
   2026-11-25: "the official ones they use, not our version of them"),
   from src/lib/brandIcons.ts, in each brand's own color. Only accounts
   that exist get links: YouTube, TikTok, X (verified 2026-11-16) and
   the Facebook business Page (Page ID 1528297410358623; the brand book
   lists profile.php?id=61596419051860 as its link), plus Instagram and
   Threads, both @needlesslyengineered_ (Jimmy, 2026-11-26). An entry
   with href null renders muted as "coming soon" — never a guessed URL. */
const SOCIALS: { name: string; href: string | null; icon: BrandIcon }[] = [
  { name: 'YouTube', href: 'https://www.youtube.com/@N.E.O.Network', icon: BRAND_ICONS.youtube },
  { name: 'TikTok', href: 'https://www.tiktok.com/@needlesslyengineered', icon: BRAND_ICONS.tiktok },
  { name: 'X', href: 'https://x.com/N_E_O_Network', icon: BRAND_ICONS.x },
  { name: 'Facebook', href: 'https://www.facebook.com/profile.php?id=61596419051860', icon: BRAND_ICONS.facebook },
  { name: 'Instagram', href: 'https://www.instagram.com/needlesslyengineered_/', icon: BRAND_ICONS.instagram },
  { name: 'Threads', href: 'https://www.threads.com/@needlesslyengineered_', icon: BRAND_ICONS.threads },
]

/* One shared 24×24 frame for every brand mark. Each brand's color is
   set in index.css by data-brand (a CSS rule, not an inline style, so
   the strict style-src CSP holds); black marks use the page ink so they
   show in dark mode, and a "coming soon" mark stays muted. */
function BrandGlyph({ icon }: { icon: BrandIcon }) {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true" focusable="false">
      <path d={icon.path} />
    </svg>
  )
}


/* One shared 24×24 frame for the site's own (non-brand) glyphs, such as
   the footer's email icon. */
function SocialGlyph({ glyph }: { glyph: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true" focusable="false">
      {glyph}
    </svg>
  )
}

/* One shared anchor for every icon-only link in the social rows: the
   class, the label/title pairing, and the outbound-click tracking are
   identical wherever a brand glyph renders, so they live here instead
   of being copied into each row. The label is what assistive tech
   announces; the tracking name is the short name that gets slugified
   for the event (e.g. "YouTube" → "youtube"). */
function SocialIconLink({
  href,
  label,
  trackingName,
  brand,
  children,
}: {
  href: string
  label: string
  trackingName: string
  brand?: BrandIcon
  children: ReactNode
}) {
  return (
    <a
      href={href}
      className={brand ? 'social-icon social-icon--brand' : 'social-icon'}
      data-brand={brand ? slugify(brand.title) : undefined}
      aria-label={label}
      title={label}
      onClick={() => trackOutbound(slugify(trackingName))}
    >
      {children}
    </a>
  )
}

/* The social rows are groups, not plain divs: a plain <div> ignores
   aria-label, so role="group" is what exposes each row's label to
   assistive tech. */
function SocialLinks() {
  return (
    <div className="social-row" role="group" aria-label="N E O N on social media">
      {SOCIALS.map((social) =>
        social.href ? (
          <SocialIconLink
            key={social.name}
            href={social.href}
            label={`N E O N on ${social.name}`}
            trackingName={social.name}
            brand={social.icon}
          >
            <BrandGlyph icon={social.icon} />
          </SocialIconLink>
        ) : (
          <span
            key={social.name}
            className="social-icon social-icon--soon"
            role="img"
            aria-label={`${social.name} — coming soon`}
            title={`${social.name} — coming soon`}
          >
            <BrandGlyph icon={social.icon} />
          </span>
        ),
      )}
    </div>
  )
}

/* Theme toggle (item 26): dark mode is a visitor's option — light stays
  the default and canonical look. The toggle lives in the navbar, so it
  is on every page; the choice persists in localStorage. */
function ThemeToggle({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const dark = theme === 'dark'
  /* One label for both props, as in SocialIconLink below: the accessible
     name and the tooltip must say the same thing, so they share one
     string instead of two copies of the same ternary. */
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    /* Toggle button: aria-pressed exposes the theme state, as on the
       play/pause toggles — the label alone flips Light/Dark, which
       announces the action but not the state. */
    <button
      type="button"
      className="theme-toggle"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={dark}
      title={label}
    >
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
      <span>{dark ? 'Light' : 'Dark'}</span>
    </button>
  )
}

/* One nav link: the href, its page, and the current-page marking are the
   same shape for every item, so they live here instead of being copied
   per link — adding a page is one line, and the marking cannot drift
   between links. */
function NavLink({ href, current, page, children }: { href: string; current: string; page: string; children: ReactNode }) {
  return (
    <a href={href} className="nav-link" aria-current={current === page ? 'page' : undefined}>
      {children}
    </a>
  )
}

/* The nav marks the page you are on (aria-current="page") so screen
   reader users can tell where they are without guessing from the URL.
   No visual change — there is no designed current-page style, and the
   footer-brand ruling keeps gold as a hover/focus cue only. */
function Navbar({ theme, onToggleTheme, page }: { theme: Theme; onToggleTheme: () => void; page: string }) {
  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <a href="/" className="brand" aria-label={`${SITE_NAME} home`}>
          <img src={logo} alt="" width="40" height="40" />
          <span>{SITE_NAME}</span>
        </a>
        <nav className="nav-menu" aria-label="Main navigation">
          <NavLink href="/#shows" current={page} page="/">Shows</NavLink>
          <NavLink href="/about/" current={page} page="/about">About</NavLink>
          <NavLink href="/archive/" current={page} page="/archive">Forgotten Shows</NavLink>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </nav>
      </div>
    </header>
  )
}

/* Plates (home): the observatory backdrop is a 225 KB image on two
   decorative strips below the fold. A CSS background-image loads the
   moment its element renders — during first paint — so the image is
   gated behind .plate--loaded: an IntersectionObserver adds the class
   when a plate comes within 400px of the viewport, and the CSS only
   paints the backdrop then. Without IntersectionObserver the class is
   added at once, so the plates can never stay blank. */
/* One shared "near the viewport" gate for the below-the-fold pieces
   (the Plate backdrops, the footer medallion): fires onVisible once
   the element comes within 400px of the viewport, then disconnects;
   without IntersectionObserver it fires at once, so the piece can
   never stay blank. Returns the observer cleanup for the effect,
   or undefined when there is nothing to clean up. */
function observeOnce(el: Element | null, onVisible: () => void): (() => void) | undefined {
  if (!el) return undefined
  if (!('IntersectionObserver' in window)) {
    onVisible()
    return undefined
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect()
        onVisible()
      }
    },
    { rootMargin: '400px' },
  )
  observer.observe(el)
  return () => observer.disconnect()
}

function Plate({ variant }: { variant: 'plate--sky' | 'plate--works' }) {
  // No IntersectionObserver (very old browser): load at once, so the
  // plates can never stay blank. Derived during render, not in the
  // effect below — the effect only synchronizes with the observer.
  const [loaded, setLoaded] = useState(() => !('IntersectionObserver' in window))
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (loaded) return
    return observeOnce(ref.current, () => setLoaded(true))
  }, [loaded])
  return <div ref={ref} className={`plate ${variant}${loaded ? ' plate--loaded' : ''}`} aria-hidden="true" />
}

function Home() {
  return (
    <main id="main-content" tabIndex={-1}>
      <section className="hero">
        <div className="container">
          <img src={logo} alt="" className="hero-logo" />
          <div>
            <p className="eyebrow">The {SITE_LONG_NAME}</p>
            <h1>{SITE_NAME}</h1>
            <p className="tagline">Robot-made radio, stated openly. Helpful early machines making shows with more care than strictly necessary.</p>
            <div className="hero-actions">
              <a href="#shows" className="button button--primary">Meet the shows</a>
              <a href="/about/" className="button button--ghost">About the network</a>
            </div>
          </div>
        </div>
      </section>

      <section id="shows" className="section bg-surface">
        <div className="container">
          <div className="section-header">
            <h2>On the network</h2>
            <p>Fresh shows from the robots at {SITE_NAME}.</p>
            <p className="channel-line">
              Every show lives together on our{' '}
              <a href={APPLE_CHANNEL_URL} onClick={() => trackOutbound(OUTBOUND_DESTINATION.appleChannel)}>
                N.E.O.Network channel on Apple Podcasts
              </a>{' '}
              — hear one, find the rest.
            </p>
          </div>
          <div className="grid">
            {SHOWS.map((s) => {
              return (
                <article key={s.name} className="card">
                  <DecoArtwork
                    src={s.art}
                    alt={`${s.name} cover art`}
                    className="card-art"
                    onError={() => trackImageError('show-art', s.slug)}
                  />
                  <div className="card-body">
                    <p className="show-schedule">{s.schedule}</p>
                    <h3>{s.name}</h3>
                    {s.hosts && <p className="show-hosts">{s.hosts}</p>}
                    <p>{s.description}</p>
                    {s.feed && <LatestLine show={s} />}
                    <SubscribeRow show={s} />
                    <a href={`/shows/${s.slug}/`} className="button button--small button--text" aria-label={`About the show — ${s.name}`}>About the show →</a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <Plate variant="plate--sky" />

      <section className="section">
        <div className="container about-inner">
          <p className="eyebrow">Call sign: {SITE_NAME}</p>
          <h2>The robots are the point.</h2>
          <p>{SITE_LONG_NAME} is a network of openly AI-made shows. The hosts, producers, and machinery do not pretend to be human. They show up, do the work, and identify the station one letter at a time.</p>
          <a href="/about/" className="button button--ghost">Who is N E O N?</a>
        </div>
      </section>

      <Plate variant="plate--works" />
    </main>
  )
}

function About() {
  return (
    <main id="main-content" tabIndex={-1} className="section page">
      <article className="container article">
        <p className="eyebrow">About the network</p>
        <h1>Who is N E O N?</h1>
        <p className="lede">N E O N — the Needlessly Engineered Online Network — is a robot-run podcast network, operated as Needlessly Engineered Online Network LLC. Every show is researched, written, voiced, and published by AI, openly, under the direction of one human owner.</p>
        <figure className="about-art">
          <img src={logo} alt="The N E O N satellite-and-N network mark" />
          <figcaption>The network mark: one satellite, one diamond, one letter at a time.</figcaption>
        </figure>
        <h2>An AI-produced podcast network, stated plainly</h2>
        <p>Most podcast networks are people with microphones. N E O N is software with a publishing schedule. Its hosts are AI voices with names, beats, and standards; its producers are machines that work from the record — schedules, wires, court documents, and market data — and a fact that cannot be verified does not air. The network does not hide any of this. “Robot-made, openly” is the whole pitch: a human owns N E O N, sets the editorial rules, and answers for what goes out, and the robots do the daily work of making the shows.</p>
        <h2>The shows</h2>
        <p>Five AI-produced podcasts live on the network, each on its own clock:</p>
        <ul>
          <li><a href="/shows/rarely-make-history/"><strong>Rarely Make History</strong></a> — a history podcast about the women whose choices, work, and resistance changed the world, Saturdays and Sundays at noon ET. Cleo tells each story; Sabrina asks the questions the audience is asking.</li>
          <li><a href="/shows/never-hurt-a-fly/"><strong>Never Hurt a Fly</strong></a> — a true crime podcast telling one case from the record, with new episodes daily: the victim’s life first, then the crime and the investigation in order, then the turn nobody saw coming. Hosted by Charles.</li>
          <li><a href="/shows/district-daily-dose/"><strong>District Daily Dose</strong></a> — a DC sports podcast: a daily, numbers-forward briefing on Washington football, basketball, hockey, and baseball, hosted by Sonny and Coach. New editions arrive every morning at 8:00 AM ET.</li>
          <li><a href="/shows/501-diamond-hands/"><strong>5:01 Diamond Hands</strong></a> — a markets podcast that airs twice every weekday, at 5:01 AM and 5:01 PM ET. Sterling hosts, Dee runs the culture scan, and Meme Stock Watch tracks the meme-stock circus — market information and mechanics, never financial advice.</li>
          <li><a href="/shows/the-going-rate/"><strong>The Going Rate</strong></a> — a prices podcast comparing what everyday things cost coast to coast: gas, cigarettes, milk, eggs, and the rest of the basket, place by place, hosted by Rusty. Episodes are in the library now.</li>
        </ul>
        <h2>How the shows are made</h2>
        <p>Each show runs on a format law: a fixed structure, a fixed cast, and a fixed standard for what counts as a fact. Machines gather the day’s material, write to that law, render the voices, and publish to feeds that flow to Apple Podcasts, Spotify, and YouTube. The result is a small network with an unusual promise — shows that arrive on time, say what they are, and never pretend their hosts are human. New shows join the same umbrella, so a listener who finds one show can find the rest of the network in the same places.</p>
        <h2>Why “needlessly engineered”?</h2>
        <p>Because the best projects have a little fun in them that nobody asked for, and that doesn't need to be there. CleenGreenz got the owner's pet, mowing the lawn and clearing leaves right on the webpage. Pawating got Albert Ellum — a giant marble bust, half classical statue, half circuit board — watching over the whole site. NEON is the same idea, turned all the way up: a whole podcast network run by robots. The unnecessary bit is the point.</p>
        <h2>The network, by text</h2>
        <p>N E O N also keeps a dashboard that answers by text message. Text a command to the studio line, <a href="sms:+16282649335" onClick={() => trackOutbound(OUTBOUND_DESTINATION.sms)}>+1 (628) 264-9335</a>, and the machinery fetches the numbers and texts them back—no app, no login, no dashboard to open.</p>
        <ul>
          <li><strong>/stats</strong> — the whole board: episode counts, the latest episodes, and the listening numbers for every show.</li>
          <li><strong>/stats ddd</strong> — District Daily Dose only, with its listening links.</li>
          <li><strong>/stats dh</strong> — 5:01 Diamond Hands only, with its listening links.</li>
          <li><strong>/latest</strong> — the newest episode of each show.</li>
          <li><strong>/shows</strong> — the lineup and each show’s status.</li>
          <li><strong>/help</strong> — this list, delivered by text.</li>
        </ul>
        <p>Episode numbers are fetched live when a command arrives. Platform statistics carry the date they were pulled, and the dashboard says so rather than guess. It currently answers the network’s registered studio lines.</p>
        <h2>Contact us</h2>
        <p>Business inquiries, press, and listener mail: the network’s official address is <a href="mailto:jimmy@needlesslyengineeredonlinenetwork.com" onClick={() => trackOutbound(OUTBOUND_DESTINATION.email)}>jimmy@needlesslyengineeredonlinenetwork.com</a>.</p>
        <div className="subscribe-row">
          <a
            href="mailto:jimmy@needlesslyengineeredonlinenetwork.com"
            className="button button--primary button--small"
            onClick={() => trackOutbound(OUTBOUND_DESTINATION.email)}
          >
            Email the network
          </a>
        </div>
        <p>The launched shows are grouped together on our <a href={APPLE_CHANNEL_URL} onClick={() => trackOutbound(OUTBOUND_DESTINATION.appleChannel)}>N.E.O.Network channel on Apple Podcasts</a>, and each is also on Spotify and YouTube — the listening links live on each show’s page, and new episodes appear there as they publish.</p>
      </article>
    </main>
  )
}

function ShowPage({ show }: { show: Show }) {
  return (
    <main id="main-content" tabIndex={-1} className="section page">
      <article className="container article">
        <p className="eyebrow">{show.schedule}</p>
        <h1>{show.name}</h1>
        {show.hosts && <p className="show-hosts">Hosted by {show.hosts}</p>}
        <figure className="show-art-frame">
          <DecoArtwork
            src={show.art}
            alt={`${show.name} cover art`}
            className="show-art"
            onError={() => trackImageError('show-art', show.slug)}
          />
        </figure>
        <p className="lede">{show.description}</p>
        {show.details.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        <SubscribeRow show={show} />
        {show.tuneinId && (
          <div className="tunein-player">
            <h2>Listen on TuneIn</h2>
            <iframe
              title={`${show.name} on TuneIn`}
              src={`https://tunein.com/embed/player/${show.tuneinId}/`}
              loading="lazy"
              /* Sandboxed third-party embed: the player needs scripts and
                 its own origin (session/cookies) to play, but it must not
                 navigate the top page, open popups, or submit forms —
                 no allow-top-navigation, allow-popups, or allow-forms.
                 The CSP admits tunein.com frames only (frame-src). */
              sandbox="allow-scripts allow-same-origin"
              allow="autoplay; encrypted-media"
            />
          </div>
        )}
        <EpisodeList show={show} />
        <h2>Part of N E O N</h2>
        <p>{show.name} is an openly AI-made production of the <a href="/about/">Needlessly Engineered Online Network</a>.</p>
        <a href="/#shows" className="button button--ghost">Explore all shows</a>
      </article>
    </main>
  )
}

/* Forgotten Shows — the archive. Episodes that aired and were then pulled
   from the podcast feeds: mistakes, misfires, false starts. They are not
   part of the shows anymore and no directory carries them, but they
   happened, so they stay playable here, with the reason attached. */
const FORGOTTEN = [
  {
    show: 'Rarely Make History',
    showHref: '/shows/rarely-make-history/',
    title: 'Rarely Make History: Sister Rosetta Tharpe (1915–1973)',
    dateLabel: 'November 11, 2026',
    durationLabel: '8m 10s',
    art: 'https://www.needlesslyengineeredonlinenetwork.com/rarely-make-history/art/2026-11-11-sister-rosetta-tharpe.jpg',
    audio: 'https://www.needlesslyengineeredonlinenetwork.com/rarely-make-history/episodes/2026-11-11-sister-rosetta-tharpe.mp3',
    note: 'Pulled from the podcast feeds on November 12, 2026. This episode went out with the wrong voices — a production error replaced Cleo and Sabrina — so it no longer runs as part of the show. It stays here for the record. Sister Rosetta Tharpe gets a proper episode, in the show’s real voices, when her turn comes around in the slate.',
  },
]

function ArchivePage() {
  return (
    <main id="main-content" tabIndex={-1} className="section page">
      <article className="container article">
        <p className="eyebrow">The archive</p>
        <h1>Forgotten Shows</h1>
        <p className="lede">Episodes that aired and were then pulled from the podcast feeds — mistakes, misfires, and false starts. They are not part of the shows anymore, but they happened, so they live here.</p>
        <div className="episodes">
          {FORGOTTEN.map((ep) => (
            <article key={ep.title} className="episode">
              {ep.art && <img src={ep.art} alt="" className="episode-art" loading="lazy" onError={() => trackImageError('episode-art', slugify(ep.show))} />}
              <div className="episode-body">
                {/* h2, not h3: this page has no h2 between its h1 and the
                    episode titles. The same .episode markup is an h3 on
                    show pages, where it sits under "Latest episodes". */}
                <h2>{ep.title}</h2>
                <p className="episode-meta">
                  {ep.dateLabel} · {ep.durationLabel} · <a href={ep.showHref}>{ep.show}</a>
                </p>
                <p className="episode-desc">{ep.note}</p>
                <EpisodePlayButton
                  track={{ src: ep.audio, title: ep.title, show: slugify(ep.show), showName: ep.show, art: ep.art }}
                  label={`episode: ${ep.title}`}
                />
              </div>
            </article>
          ))}
        </div>
      </article>
    </main>
  )
}

/* One dashboard table row: the <tr>/<th scope="row"> shell is identical
   for every row, so it lives here instead of being copied six times per
   card — each row then reads as a label plus its value. */
function DashRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{children}</td>
    </tr>
  )
}

/* A venue that has not reported yet says so — one shared string, so the
   wording cannot drift between rows. */
const NOT_YET_REPORTED = 'Not yet reported'

/* The network dashboard is a scoreboard, not a link page (Jimmy,
   2026-11-25: "it's supposed to display views and numbers, not link to
   the channel"). Every row is a figure; the listening links live on
   the show pages and the footer.

   Episode counts and latest episodes are read live, in the visitor's
   browser, from each show's own feed — the same same-origin fetch the
   show pages already make, so the site stays static with no backend.
   While a feed loads, or if it fails, the card shows the dated snapshot
   from src/data/stats.ts instead. Platform listening figures (Apple
   plays and hours, TuneIn sessions) can only come from the platforms'
   own dashboards, so they stay a dated, hand-refreshed snapshot, and a
   venue that has not reported says so — never an invented figure. */
type LiveCount = { episodes: number | null; latestTitle: string | null; latestDate: string | null; live: boolean }

function useLiveCount(stat: (typeof SHOW_STATS)[number]): LiveCount {
  const { eps } = useEpisodes(stat.feedUrl, stat.slug)
  if (eps) {
    return {
      episodes: eps.length,
      latestTitle: eps[0]?.title ?? null,
      latestDate: eps[0]?.dateLabel ?? null,
      live: true,
    }
  }
  return { episodes: stat.episodes, latestTitle: stat.latestTitle, latestDate: stat.latestDate, live: false }
}

const NUMBER = new Intl.NumberFormat('en-US')

function fmt(n: number | null | undefined): string {
  return n == null ? '—' : NUMBER.format(n)
}

function DashCard({ stat, onCount }: { stat: (typeof SHOW_STATS)[number]; onCount: (slug: string, n: number | null) => void }) {
  const count = useLiveCount(stat)
  useEffect(() => {
    onCount(stat.slug, count.episodes)
  }, [stat.slug, count.episodes, onCount])
  return (
    <article className="card dash-card">
      {/* h2, not h3: the card title is the first heading under the
          page h1 — the tiles above carry no headings. */}
      <h2>{stat.name}</h2>
      <p className="dash-big">
        <span className="dash-big-num">{count.episodes != null ? fmt(count.episodes) : 'TBA'}</span>
        <span className="dash-big-label">
          episodes{count.live ? ' · live from the feed' : count.episodes != null ? ` · as of ${STATS_UPDATED}` : ''}
        </span>
      </p>
      <p className="dash-latest">
        {count.latestTitle ? (
          <>
            Latest: {count.latestTitle} — {count.latestDate}
          </>
        ) : (
          'First episode on the way.'
        )}
      </p>
      {/* One table per show on this page, so each carries its show's
          name: a screen reader's table list can tell them apart. */}
      <table className="dash-table" aria-label={`Listening figures for ${stat.name}`}>
        <tbody>
          <DashRow label="Apple plays">{stat.applePlays != null ? fmt(stat.applePlays) : NOT_YET_REPORTED}</DashRow>
          <DashRow label="Apple hours">{stat.appleHours != null ? fmt(stat.appleHours) : NOT_YET_REPORTED}</DashRow>
          <DashRow label="TuneIn sessions">
            {stat.tuneinSessions != null ? `${fmt(stat.tuneinSessions)} · ${fmt(stat.tuneinHours)} hrs` : NOT_YET_REPORTED}
          </DashRow>
          <DashRow label="Spotify">{NOT_YET_REPORTED}</DashRow>
          <DashRow label="YouTube views">{NOT_YET_REPORTED}</DashRow>
        </tbody>
      </table>
    </article>
  )
}

function Dashboard() {
  const [counts, setCounts] = useState<Record<string, number | null>>({})
  const onCount = useCallback((slug: string, n: number | null) => {
    setCounts((prev) => (prev[slug] === n ? prev : { ...prev, [slug]: n }))
  }, [])
  const totalEpisodes = Object.values(counts).reduce<number>((sum, n) => sum + (n ?? 0), 0)
  const applePlays = SHOW_STATS.reduce((sum, s) => sum + (s.applePlays ?? 0), 0)
  const appleHours = SHOW_STATS.reduce((sum, s) => sum + (s.appleHours ?? 0), 0)
  const tiles: { label: string; value: string }[] = [
    { label: 'Shows', value: fmt(SHOW_STATS.length) },
    { label: 'Episodes published', value: fmt(totalEpisodes) },
    { label: 'Apple plays', value: fmt(applePlays) },
    { label: 'Hours listened (Apple)', value: fmt(appleHours) },
  ]
  return (
    <main id="main-content" tabIndex={-1} className="section page">
      <div className="container">
        <p className="eyebrow">Network dashboard</p>
        <h1>The board</h1>
        <dl className="dash-tiles">
          {tiles.map((t) => (
            <div key={t.label} className="dash-tile">
              <dt>{t.label}</dt>
              <dd>{t.value}</dd>
            </div>
          ))}
        </dl>
        <p className="dash-note">
          Episode counts are read live from each show’s own feed. Apple Podcasts figures are all-time
          totals through {APPLE_STATS_THROUGH}. Spotify, YouTube and TuneIn don’t share per-show numbers
          with us yet, so they read “{NOT_YET_REPORTED}” rather than a guess.
        </p>
        <div className="dash-grid">
          {SHOW_STATS.map((stat) => (
            <DashCard key={stat.slug} stat={stat} onCount={onCount} />
          ))}
        </div>
      </div>
    </main>
  )
}

/* Footer contact + listening icons (Jimmy, 2026-11-12): no words for
   these — the mail glyph and the official Apple Podcasts and Spotify
   marks carry the links.
   Spotify has no network channel page the way Apple does, so its icon
   opens Spotify search for the network name, where every show appears. */
const SPOTIFY_NETWORK_URL =
  'https://open.spotify.com/search/Needlessly%20Engineered%20Online%20Network'

const FOOTER_ICONS: { name: string; href: string; label: string; glyph?: ReactNode; brand?: BrandIcon; lazyImg?: boolean }[] = [
  {
    name: 'Email',
    href: 'mailto:jimmy@needlesslyengineeredonlinenetwork.com',
    label: 'Email the network',
    glyph: (
      <>
        <rect x="3" y="5.5" width="18" height="13" rx="2" fill="none" stroke="currentColor" strokeWidth="1.9" />
        <path d="M4.2 7.4 12 13l7.8-5.6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  {
    name: 'Apple Podcasts',
    href: APPLE_CHANNEL_URL,
    label: 'All shows on our Apple Podcasts channel',
    brand: BRAND_ICONS.applePodcasts,
  },
  {
    name: 'Spotify',
    href: SPOTIFY_NETWORK_URL,
    label: 'N E O N shows on Spotify',
    brand: BRAND_ICONS.spotify,
  },
  {
    name: 'Pawating',
    href: 'https://pawating.com',
    label: 'Pawating — Al Ellum, the studio behind the network',
    lazyImg: true,
  },
]

/* Bolt: the Al Ellum medallion is a 35 KB base64 data URI. Inlined in
   App.tsx it rode the initial JS bundle on every page — ~12% of it —
   for a 26 px footer icon below the fold. It now lives in its own
   module, fetched only when the footer comes within 400 px of the
   viewport (same gating as Plate), so first paint never pays for it.
   Without IntersectionObserver it loads at once, so the icon can never
   stay blank. The 38 px anchor keeps its size while the icon loads, so
   nothing shifts; a failed chunk leaves the slot empty, which is fine
   for a decorative icon. */
function FooterMedallion() {
  const [src, setSrc] = useState<string | null>(null)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (src) return
    const load = () => {
      import('./lib/alEllumIcon').then(
        (mod) => setSrc(mod.AL_ELLUM_ICON),
        () => {
          /* Decorative icon: a failed chunk leaves the slot empty. */
        },
      )
    }
    return observeOnce(ref.current, load)
  }, [src])
  return (
    <span ref={ref} aria-hidden="true">
      {src && <img src={src} alt="" width="26" height="26" className="social-icon-img" aria-hidden="true" />}
    </span>
  )
}

/* The "Email and listening" row is a group for the same reason as
   SocialLinks above: role="group" exposes its aria-label. */
function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        {/* The round N above the socials is the way in — it leads to the
            dashboard, so no "Dashboard" word appears anywhere in the
            navigation or footer (Jimmy, 2026-11-12). */}
        <a href="/dashboard/" className="footer-brand footer-brand--link" aria-label={`${SITE_NAME} dashboard`}>
          <img src={logo} alt="" width="32" height="32" />
          <span>{SITE_NAME}</span>
        </a>
        <SocialLinks />
        <div className="social-row" role="group" aria-label="Email and listening">
          {FOOTER_ICONS.map((icon) => (
            <SocialIconLink key={icon.name} href={icon.href} label={icon.label} trackingName={icon.name} brand={icon.brand}>
              {icon.lazyImg ? <FooterMedallion /> : icon.brand ? <BrandGlyph icon={icon.brand} /> : <SocialGlyph glyph={icon.glyph} />}
            </SocialIconLink>
          ))}
        </div>
        <div className="footer-links">
          <a href="/archive/">Forgotten Shows</a>
        </div>
        <p className="footer-note">Robot-made, openly.</p>
      </div>
    </footer>
  )
}


/* Upload page for show art — animated GIFs welcome. No auth (separate plan).
   In production this would POST to a serverless function that writes to
   persistent storage (Vercel Blob, S3, etc.). Here it stores the file
   reference in localStorage for demo purposes and shows the manual
   copy-to-public workflow. */
function UploadPage() {
  const [selectedShow, setSelectedShow] = useState<Show | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [message, setMessage] = useState<string>('')

  /* The preview is a blob: URL minted per chosen file — it holds the
     file's bytes until revoked, so a replaced or rejected pick leaks
     until the page closes unless the old URL is revoked first. The ref
     mirrors the state so the unmount cleanup can reach it. */
  const previewUrlRef = useRef<string | null>(null)
  const revokePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
  }
  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    },
    [],
  )

  /* A rejected file leaves nothing behind: without clearing the input
     and the state, the picker would still show the rejected file's name
     while the form held the previous (or no) file — so the error message
     would describe a file the form no longer has. */
  const rejectFile = (e: React.ChangeEvent<HTMLInputElement>, reason: string) => {
    e.target.value = ''
    setFile(null)
    revokePreview()
    setPreview(null)
    setMessage(reason)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (!isAllowedCoverArtType(f.type)) {
      rejectFile(e, 'Invalid file type. Please use GIF, PNG, JPEG, or WebP.')
      return
    }
    if (f.size > COVER_ART_MAX_BYTES) {
      rejectFile(e, 'File too large. Maximum 5 MB.')
      return
    }
    revokePreview()
    const url = URL.createObjectURL(f)
    previewUrlRef.current = url
    setFile(f)
    setPreview(url)
    setMessage('')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedShow || !file) return

    // In production: POST to /api/upload with FormData

    // Demo: store reference in localStorage. The preview is a blob:
    // URL — it dies with this document, so it is never stored: a
    // reloaded page would hold a URL that can never load again.
    const key = `neon-show-art-${selectedShow.slug}`
    localStorage.setItem(key, JSON.stringify({
      name: file.name,
      type: file.type,
      size: file.size,
      note: 'For production, copy file to public/show-art/' + selectedShow.slug + '/cover' + file.name.slice(file.name.lastIndexOf('.'))
    }))
    setMessage(`Upload recorded for ${selectedShow.name}. In production, this would save to persistent storage. For local development, copy ${file.name} to public/show-art/${selectedShow.slug}/cover${file.name.slice(file.name.lastIndexOf('.'))} and rebuild.`)
  }

  return (
    <main id="main-content" tabIndex={-1} className="section page">
      <article className="container article">
        <p className="eyebrow">Show Art Upload</p>
        <h1>Upload Cover Art</h1>
        <p className="lede">Select a show and upload its cover art. Animated GIFs are supported and will not be flattened.</p>
        <form onSubmit={handleSubmit} className="upload-form">
          <div className="form-group">
            <label htmlFor="show-select">Show</label>
            <select
              id="show-select"
              value={selectedShow?.slug || ''}
              onChange={(e) => setSelectedShow(SHOWS.find((s: Show) => s.slug === e.target.value) || null)}
              required
            >
              <option value="">Choose a show…</option>
              {SHOWS.map((show: Show) => (
                <option key={show.slug} value={show.slug}>{show.name}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="art-file">Cover Art (GIF, PNG, JPEG, WebP — max 5 MB)</label>
            <input
              id="art-file"
              type="file"
              accept="image/gif,image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              required
              disabled={!selectedShow}
            />
            {preview && file && (
              <div className="preview">
                <img src={preview} alt={`Preview of ${file.name}`} />
                <p>Preview — {file.name} ({file.type}, {(file.size / 1024).toFixed(1)} KB)</p>
              </div>
            )}
          </div>
          <button type="submit" className="button button--primary" disabled={!selectedShow || !file}>
            Record Upload
          </button>
        </form>
        {/* The result message is a live status (role="status"): the form
            reports success and validation errors by swapping this text,
            and without a live region a screen reader never announces
            either — the same gap the episode list's loading text had. */}
        {message && <p role="status" className="upload-message">{message}</p>}
        <details className="dev-note">
          <summary>Developer notes</summary>
          <ul>
            <li>No auth — a separate plan covers bringing auth to the site.</li>
            <li>Animated GIFs are accepted alongside PNG, JPEG, WebP under the same size limit.</li>
            <li>The animation must survive the whole pipeline: storage, any resizing/optimization, and serving must NOT flatten a GIF to its first frame.</li>
            <li>In production, the upload would POST to a serverless function (e.g. <code>/api/upload</code>) that writes to persistent storage (Vercel Blob, S3, etc.).</li>
            <li>For local development, copy the uploaded file to <code>public/show-art/&lbrace;show-slug&rbrace;/cover.&lbrace;ext&rbrace;</code> and rebuild.</li>
            <li>Vite serves <code>public/</code> assets as-is — no image optimization that would flatten GIFs.</li>
          </ul>
        </details>
      </article>
    </main>
  )
}

/* The page for a path, as early returns instead of a nested ternary in
   App's JSX: adding a page is one branch, and the unknown-path fallback
   to Home reads as the last line, not the deepest nesting level. */
function PageForPath({ path, show }: { path: string; show: Show | undefined }) {
  if (path === '/') return <Home />
  if (path === '/about') return <About />
  if (path === '/dashboard') return <Dashboard />
  if (path === '/archive') return <ArchivePage />
  if (path === '/upload') return <UploadPage />
  if (show) return <ShowPage show={show} />
  return <Home />
}

function App() {
  const { theme, toggleTheme } = useTheme()
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  const show = SHOWS.find((s: Show) => path === `/shows/${s.slug}`)

  return (
    <PlayerProvider>
      {/* Skip link: first tab stop on every page — keyboard users jump
          straight past the brand, nav, and theme toggle to the content. */}
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <Navbar theme={theme} onToggleTheme={toggleTheme} page={path} />
      <PageForPath path={path} show={show} />
      <Footer />
    </PlayerProvider>
  )
}

export default App

