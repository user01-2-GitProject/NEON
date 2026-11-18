import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import logo from './assets/neon-logo.png'
import { SHOW_STATS, APPLE_CHANNEL_URL, YOUTUBE_PODCASTS_URL, STATS_UPDATED, APPLE_STATS_THROUGH } from './data/stats'
import { formatDate, formatDuration, parseDuration } from './lib/format'
import { recordEvent } from './telemetry'

const SITE_NAME = 'N E O N'
const SITE_LONG_NAME = 'Needlessly Engineered Online Network'

/* Theme (item 26): 'neon-theme' in localStorage wins; with no stored
   choice the visitor's OS preference decides on first visit. The
   matching inline script in each page's <head> applies the same choice
   before first paint, so dark visitors never see a light flash. */
const THEME_KEY = 'neon-theme'
type Theme = 'light' | 'dark'

function getStoredTheme(): Theme | null {
  try {
    const stored = localStorage.getItem(THEME_KEY)
    return stored === 'dark' || stored === 'light' ? stored : null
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
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme() ?? getPreferredTheme())
  useEffect(() => {
    applyTheme(theme)
  }, [theme])
  useEffect(() => {
    // No stored choice: follow the OS if it changes while the page is open.
    if (getStoredTheme() != null) return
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

const SHOWS = [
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
    apple: 'https://podcasts.apple.com/us/podcast/id6834241104',
    spotify: 'https://open.spotify.com/show/1H6g9osyrcxHQga5DUQTy5',
    youtube: 'https://www.youtube.com/playlist?list=PLIzAycd0nZoU',
    tunein: 'https://tunein.com/radio/The-Going-Rate-p4868263/',
    tuneinId: 'p4868263',
  },
] as const

type Show = (typeof SHOWS)[number]

/* Feed-driven episodes: the publishing pipeline. Each show's RSS feed is
   the source of truth — publish an episode to the feed and it appears
   here with no site change. Feeds are fetched straight from
   the network's own domain, where they are served same-origin. */
type Episode = {
  title: string
  ts: number
  dateLabel: string
  durationSecs: number | null
  description: string
  art: string | null
  audio: string | null
}

const feedCache = new Map<string, Promise<Episode[]>>()

function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const text = (doc.body.textContent || '').replace(/\s+/g, ' ').trim()
  return text.length > 280 ? `${text.slice(0, 280).trimEnd()}…` : text
}

function childText(item: Element, tag: string): string | null {
  const el = item.getElementsByTagName(tag)[0]
  return el ? el.textContent : null
}

function fetchEpisodes(feedUrl: string): Promise<Episode[]> {
  const cached = feedCache.get(feedUrl)
  if (cached) return cached
  const pending = (async () => {
    const res = await fetch(feedUrl)
    if (!res.ok) throw new Error(`Feed request failed: ${res.status}`)
    const xml = await res.text()
    const doc = new DOMParser().parseFromString(xml, 'text/xml')
    if (doc.querySelector('parsererror')) throw new Error('Feed parse failed')
    const episodes = Array.from(doc.querySelectorAll('item')).map((item) => {
      const pubDate = childText(item, 'pubDate') || ''
      const date = new Date(pubDate)
      const image = item.getElementsByTagName('itunes:image')[0]
      const enclosure = item.getElementsByTagName('enclosure')[0]
      return {
        title: (childText(item, 'title') || 'Untitled episode').trim(),
        ts: Number.isNaN(date.getTime()) ? 0 : date.getTime(),
        dateLabel: formatDate(pubDate),
        durationSecs: parseDuration(childText(item, 'itunes:duration')),
        description: stripHtml(childText(item, 'description') || ''),
        art: image ? image.getAttribute('href') : null,
        audio: enclosure ? enclosure.getAttribute('url') : null,
      }
    })
    episodes.sort((a, b) => b.ts - a.ts)
    return episodes
  })()
  feedCache.set(feedUrl, pending)
  return pending
}

function useEpisodes(feed: string | null) {
  const [state, setState] = useState<{ eps: Episode[] | null; failed: boolean }>({
    eps: null,
    failed: false,
  })
  useEffect(() => {
    if (!feed) return
    let alive = true
    fetchEpisodes(feed).then(
      (eps) => {
        if (alive) setState({ eps, failed: false })
      },
      () => {
        if (alive) setState({ eps: null, failed: true })
      },
    )
    return () => {
      alive = false
    }
  }, [feed])
  return state
}

/* In-site audio player (Jimmy, 2026-11-16): one shared <audio> element
   owned by the App, so a visitor starts an episode from its row and the
   bottom bar carries play/pause, seek, speed, and ±15s while they stay
   on the page. Audio URLs come from the feeds' enclosure elements — the
   same source the episode lists already read; all 63 live enclosure
   URLs returned 200 when the player was built (2026-11-16). Each show
   page is its own document (no client-side routing), so playback stops
   on a page change; the bar does not pretend otherwise. */
type Track = {
  audio: string
  title: string
  show: string
  art: string | null
  durationSecs: number | null
}

type PlayerApi = {
  track: Track | null
  isPlaying: boolean
  currentTime: number
  duration: number
  rate: number
  playEpisode: (track: Track) => void
  toggle: () => void
  seekTo: (secs: number) => void
  skip: (deltaSecs: number) => void
  setRate: (rate: number) => void
}

const PlayerContext = createContext<PlayerApi | null>(null)

function usePlayer(): PlayerApi {
  const api = useContext(PlayerContext)
  if (!api) throw new Error('usePlayer must be used inside PlayerProvider')
  return api
}

const PLAYBACK_RATES = [1, 1.25, 1.5, 2]

function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const trackRef = useRef<Track | null>(null)
  const rateRef = useRef(1)
  const [track, setTrack] = useState<Track | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [rate, setRateState] = useState(1)

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    const onTime = () => setCurrentTime(audio.currentTime)
    const onMeta = () => setDuration(audio.duration || 0)
    const onPlay = () => setIsPlaying(true)
    const onPause = () => setIsPlaying(false)
    const onEnded = () => setIsPlaying(false)
    audio.addEventListener('timeupdate', onTime)
    audio.addEventListener('loadedmetadata', onMeta)
    audio.addEventListener('durationchange', onMeta)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('ended', onEnded)
    return () => {
      audio.removeEventListener('timeupdate', onTime)
      audio.removeEventListener('loadedmetadata', onMeta)
      audio.removeEventListener('durationchange', onMeta)
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('ended', onEnded)
    }
  }, [])

  const playEpisode = useCallback((next: Track) => {
    const audio = audioRef.current
    if (!audio) return
    if (trackRef.current && trackRef.current.audio === next.audio) {
      // Same episode: the row button toggles play/pause.
      if (audio.paused) void audio.play().catch(() => undefined)
      else audio.pause()
      return
    }
    trackRef.current = next
    setTrack(next)
    setCurrentTime(0)
    setDuration(next.durationSecs ?? 0)
    audio.src = next.audio
    audio.playbackRate = rateRef.current
    void audio.play().catch(() => undefined)
  }, [])

  const toggle = useCallback(() => {
    const audio = audioRef.current
    if (!audio || !trackRef.current) return
    if (audio.paused) void audio.play().catch(() => undefined)
    else audio.pause()
  }, [])

  const seekTo = useCallback((secs: number) => {
    const audio = audioRef.current
    if (!audio) return
    const total = audio.duration || 0
    const clamped = total > 0 ? Math.min(Math.max(secs, 0), total) : Math.max(secs, 0)
    audio.currentTime = clamped
    setCurrentTime(clamped)
  }, [])

  const skip = useCallback(
    (deltaSecs: number) => {
      const audio = audioRef.current
      if (!audio) return
      seekTo(audio.currentTime + deltaSecs)
    },
    [seekTo],
  )

  const setRate = useCallback((next: number) => {
    const audio = audioRef.current
    rateRef.current = next
    setRateState(next)
    if (audio) audio.playbackRate = next
  }, [])

  const api: PlayerApi = {
    track,
    isPlaying,
    currentTime,
    duration,
    rate,
    playEpisode,
    toggle,
    seekTo,
    skip,
    setRate,
  }

  return (
    <PlayerContext.Provider value={api}>
      {/* The one shared audio element. No controls — the bottom bar is
          the interface. preload="metadata" so the bar knows the length
          without downloading the episode. */}
      <audio ref={audioRef} preload="metadata" />
      {children}
    </PlayerContext.Provider>
  )
}

function PlayerBar() {
  const player = usePlayer()
  const { track, isPlaying, currentTime, duration, rate } = player

  // The fixed bar would cover the footer — reserve its height at the
  // bottom of the page while a track is loaded.
  useEffect(() => {
    document.body.classList.toggle('has-player', track != null)
    return () => document.body.classList.remove('has-player')
  }, [track])

  if (!track) return null
  const total = duration > 0 ? duration : track.durationSecs ?? 0
  const seekMax = Math.floor(total)
  const elapsed = formatDuration(Math.floor(currentTime)) ?? '0:00'
  const totalLabel = formatDuration(Math.floor(total)) ?? '0:00'
  return (
    <div className="player-bar" role="region" aria-label="Audio player">
      <div className="container player-bar-inner">
        <button
          type="button"
          className="player-play"
          onClick={player.toggle}
          aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
        >
          <span aria-hidden="true">{isPlaying ? '❚❚' : '▶'}</span>
        </button>
        <button type="button" className="player-skip" onClick={() => player.skip(-15)} aria-label="Back 15 seconds">
          −15s
        </button>
        <div className="player-track">
          <p className="player-title">{track.title}</p>
          <p className="player-show">{track.show}</p>
        </div>
        <span className="player-time">{elapsed}</span>
        <input
          type="range"
          className="player-seek"
          min={0}
          max={seekMax}
          step={1}
          value={Math.min(Math.floor(currentTime), seekMax)}
          onChange={(event) => player.seekTo(Number(event.target.value))}
          aria-label={`Seek in ${track.title}`}
          disabled={seekMax === 0}
        />
        <span className="player-time">{totalLabel}</span>
        <button type="button" className="player-skip" onClick={() => player.skip(15)} aria-label="Forward 15 seconds">
          +15s
        </button>
        <div className="player-speed" role="group" aria-label="Playback speed">
          {PLAYBACK_RATES.map((r) => (
            <button
              key={r}
              type="button"
              className={`player-rate${r === rate ? ' player-rate--active' : ''}`}
              aria-pressed={r === rate}
              onClick={() => player.setRate(r)}
            >
              {r}×
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function LatestLine({ feed }: { feed: string }) {
  const { eps } = useEpisodes(feed)
  if (!eps || eps.length === 0) return null
  const latest = eps[0]
  return (
    <p className="show-latest">
      Latest: {latest.title} — {latest.dateLabel}
    </p>
  )
}

function EpisodeList({ show }: { show: Show }) {
  const { eps, failed } = useEpisodes(show.feed)
  const player = usePlayer()
  if (!show.feed) return null
  return (
    <>
      <h2>Latest episodes</h2>
      {failed ? (
        <p>
          The episode list could not be loaded from the feed just now. You can still listen on{' '}
          <a href={show.apple}>Apple Podcasts →</a>
        </p>
      ) : !eps ? (
        <p>Loading episodes…</p>
      ) : (
        <div className="episodes">
          {eps.slice(0, 10).map((ep) => {
            const track: Track | null = ep.audio
              ? { audio: ep.audio, title: ep.title, show: show.name, art: ep.art, durationSecs: ep.durationSecs }
              : null
            const isCurrent = track != null && player.track?.audio === track.audio
            const isPlaying = isCurrent && player.isPlaying
            return (
              <article key={`${ep.ts}-${ep.title}`} className="episode">
                {ep.art && <img src={ep.art} alt="" className="episode-art" loading="lazy" />}
                <div className="episode-body">
                  <h3>{ep.title}</h3>
                  <p className="episode-meta">
                    {ep.dateLabel}
                    {ep.durationSecs != null && <> · {formatDuration(ep.durationSecs)}</>}
                  </p>
                  {ep.description && <p className="episode-desc">{ep.description}</p>}
                  {track && (
                    <button
                      type="button"
                      className={`button button--ghost button--small episode-play${isCurrent ? ' episode-play--current' : ''}`}
                      onClick={() => player.playEpisode(track)}
                      aria-label={isPlaying ? `Pause ${ep.title}` : `Play ${ep.title}`}
                    >
                      {isPlaying ? '❚❚ Pause' : '▶ Play'}
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}

/* Outbound clicks are the conversion funnel: every listen action leaves
   the site, and nothing measured which destination a visitor chose, from
   which show. The handler runs before the browser follows the link. */
function trackOutbound(destination: string, show?: string): void {
  recordEvent('outbound_click', { destination, ...(show ? { show } : {}) })
}

function slugify(label: string): string {
  return label.toLowerCase().split(' ').join('-')
}

function SubscribeRow({ show }: { show: Show }) {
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
          onClick={() => trackOutbound(slugify(link.label), show.slug)}
        >
          {link.label}
        </a>
      ))}
    </div>
  )
}

/* Social links as brand glyphs, not words. Only accounts that actually
   exist get links — YouTube, TikTok, and X (verified 2026-11-16:
   https://x.com/N_E_O_Network). Facebook, Instagram, and Threads do
   not exist yet (no NEON Facebook Page, no Instagram account, Threads
   needs Instagram first), so those three render muted as "coming soon"
   with no href — never a guessed URL. */
const SOCIALS: { name: string; href: string | null; glyph: ReactNode }[] = [
  {
    name: 'YouTube',
    href: 'https://www.youtube.com/@N.E.O.Network',
    glyph: (
      <path d="M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.5A3.02 3.02 0 0 0 .5 6.19C0 8.07 0 12 0 12s0 3.93.5 5.81a3.02 3.02 0 0 0 2.12 2.14c1.88.5 9.38.5 9.38.5s7.5 0 9.38-.5a3.02 3.02 0 0 0 2.12-2.14C24 15.93 24 12 24 12s0-3.93-.5-5.81zM9.55 15.57V8.43L15.82 12l-6.27 3.57z" />
    ),
  },
  {
    name: 'TikTok',
    href: 'https://www.tiktok.com/@needlesslyengineered',
    glyph: (
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
    ),
  },
  {
    name: 'X',
    href: 'https://x.com/N_E_O_Network',
    glyph: (
      <path d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.58-6.64 7.58H.47l8.6-9.83L0 1.15h7.59l5.24 6.93 6.07-6.93zm-1.29 19.5h2.04L6.49 3.24H4.3l13.31 17.41z" />
    ),
  },
  {
    name: 'Facebook',
    href: null,
    glyph: (
      <path d="M14.7 22v-8h2.7l.4-3.2h-3.1V8.7c0-.93.26-1.56 1.6-1.56h1.6V4.3c-.28-.04-1.23-.12-2.34-.12-2.32 0-3.9 1.41-3.9 4v2.6H8.9V14h2.76v8h3.04z" />
    ),
  },
  {
    name: 'Instagram',
    href: null,
    glyph: (
      <>
        <rect x="2.8" y="2.8" width="18.4" height="18.4" rx="5.2" fill="none" stroke="currentColor" strokeWidth="2.1" />
        <circle cx="12" cy="12" r="4.3" fill="none" stroke="currentColor" strokeWidth="2.1" />
        <circle cx="17.4" cy="6.6" r="1.45" />
      </>
    ),
  },
  {
    name: 'Threads',
    href: null,
    glyph: (
      <>
        <path d="M20.4 8.4A9.2 9.2 0 1 0 21.1 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M16.9 12.1c-.3-2.3-1.9-3.8-4-3.7-2.1.1-3.6 1.8-3.5 4 .1 2 1.4 3.4 3.2 3.4 1.6 0 2.9-1.2 3.1-2.8l.5-3.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </>
    ),
  },
]

/* One shared 24×24 frame for every social glyph: the viewBox, size,
   fill, and hidden-from-assistive-tech attributes are identical wherever
   a brand glyph renders, so they live here instead of being copied into
   each link. */
function SocialGlyph({ glyph }: { glyph: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true" focusable="false">
      {glyph}
    </svg>
  )
}

function SocialLinks() {
  return (
    <div className="social-row" aria-label="N E O N on social media">
      {SOCIALS.map((social) =>
        social.href ? (
          <a
            key={social.name}
            href={social.href}
            className="social-icon"
            aria-label={`N E O N on ${social.name}`}
            title={`N E O N on ${social.name}`}
            onClick={() => trackOutbound(slugify(social.name))}
          >
            <SocialGlyph glyph={social.glyph} />
          </a>
        ) : (
          <span
            key={social.name}
            className="social-icon social-icon--soon"
            role="img"
            aria-label={`${social.name} — coming soon`}
            title={`${social.name} — coming soon`}
          >
            <SocialGlyph glyph={social.glyph} />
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
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={onToggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
      {dark ? 'Light' : 'Dark'}
    </button>
  )
}

function Navbar({ theme, onToggleTheme }: { theme: Theme; onToggleTheme: () => void }) {
  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <a href="/" className="brand" aria-label={`${SITE_NAME} home`}>
          <img src={logo} alt="" width="40" height="40" />
          <span>{SITE_NAME}</span>
        </a>
        <nav className="nav-menu" aria-label="Main navigation">
          <a href="/#shows" className="nav-link">Shows</a>
          <a href="/about/" className="nav-link">About</a>
          <a href="/archive/" className="nav-link">Forgotten Shows</a>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </nav>
      </div>
    </header>
  )
}

function Home() {
  return (
    <main id="main-content" tabIndex={-1}>
      <section className="hero">
        <div className="container">
          <img src={logo} alt="" className="hero-logo" />
          <div className="hero-copy">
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

      <section id="shows" className="section shows bg-surface">
        <div className="container">
          <div className="section-header">
            <h2>On the network</h2>
            <p>Fresh shows from the robots at {SITE_NAME}.</p>
            <p className="channel-line">
              Every show lives together on our{' '}
              <a href={APPLE_CHANNEL_URL}>N.E.O.Network channel on Apple Podcasts</a> — hear one, find the rest.
            </p>
          </div>
          <div className="grid">
            {SHOWS.map((show) => (
              <article key={show.name} className="card card--show">
                <img
                  src={show.art ?? logo}
                  alt={show.art ? `${show.name} cover art` : ''}
                  className={`card-art${show.art ? '' : ' card-art--logo'}`}
                  loading="lazy"
                />
                <div className="card-body">
                  <p className="show-schedule">{show.schedule}</p>
                  <h3>{show.name}</h3>
                  {show.hosts && <p className="show-hosts">{show.hosts}</p>}
                  <p>{show.description}</p>
                  {show.feed && <LatestLine feed={show.feed} />}
                  <SubscribeRow show={show} />
                  <a href={`/shows/${show.slug}/`} className="button button--small button--text">About the show →</a>
                  {show.page && <a href={show.page} className="button button--small button--text">Listen →</a>}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <div className="plate plate--sky" aria-hidden="true" />

      <section className="section about">
        <div className="container about-inner">
          <p className="eyebrow">Call sign: {SITE_NAME}</p>
          <h2>The robots are the point.</h2>
          <p>{SITE_LONG_NAME} is a network of openly AI-made shows. The hosts, producers, and machinery do not pretend to be human. They show up, do the work, and identify the station one letter at a time.</p>
          <a href="/about/" className="button button--ghost">Who is N E O N?</a>
        </div>
      </section>

      <div className="plate plate--works" aria-hidden="true" />
    </main>
  )
}

function About() {
  return (
    <main id="main-content" tabIndex={-1} className="section page">
      <article className="container article">
        <p className="eyebrow">About the network</p>
        <h1>Who is N E O N?</h1>
        <p className="lede">N E O N — the Needlessly Engineered Online Network — is a robot-run podcast network from Niles, Michigan, operated as Needlessly Engineered Online Network LLC. Every show is researched, written, voiced, and published by AI, openly, under the direction of one human owner.</p>
        <figure className="about-art">
          <img src={logo} alt="The N E O N satellite-and-N network mark" />
          <figcaption>The network mark: one satellite, one diamond, one letter at a time.</figcaption>
        </figure>
        <h2>An AI-produced podcast network, stated plainly</h2>
        <p>Most podcast networks are people with microphones. N E O N is software with a publishing schedule. Its hosts are AI voices with names, beats, and standards; its producers are machines that work from the record — schedules, wires, court documents, and market data — and a fact that cannot be verified does not air. The network does not hide any of this. “Robot-made, openly” is the whole pitch: a human owns N E O N, sets the editorial rules, and answers for what goes out, and the robots do the daily work of making the shows.</p>
        <h2>The shows</h2>
        <p>Five AI-produced podcasts live on the network, each on its own clock:</p>
        <ul>
          <li><a href="/shows/district-daily-dose/"><strong>District Daily Dose</strong></a> — a DC sports podcast: a daily, numbers-first briefing on Washington football, basketball, hockey, and baseball, hosted by Sonny and Coach. New editions arrive every morning at 8:00 AM ET.</li>
          <li><a href="/shows/501-diamond-hands/"><strong>5:01 Diamond Hands</strong></a> — a markets podcast that airs twice every weekday, at 5:01 AM and 5:01 PM ET. Sterling hosts, Dee runs the culture scan, and Meme Stock Watch tracks the meme-stock circus — market information and mechanics, never financial advice.</li>
          <li><a href="/shows/unsuspected-killers/"><strong>Unsuspected Killers</strong></a> — a true crime podcast telling one case from the record every Saturday at 8:00 PM ET: the victim’s life first, then the crime and the investigation in order, then the turn nobody saw coming. Narrated by Nicole.</li>
          <li><a href="/shows/rarely-make-history/"><strong>Rarely Make History</strong></a> — a history podcast about the women whose choices, work, and resistance changed the world, Saturdays and Sundays at noon ET. Cleo tells each story; Sabrina asks the questions the audience is asking.</li>
          <li><a href="/shows/the-going-rate/"><strong>The Going Rate</strong></a> — a prices podcast comparing what everyday things cost coast to coast: gas, cigarettes, milk, eggs, and the rest of the basket, place by place, hosted by Rusty. Episodes are in the library now, ahead of the show's launch.</li>
        </ul>
        <h2>How the shows are made</h2>
        <p>Each show runs on a format law: a fixed structure, a fixed cast, and a fixed standard for what counts as a fact. Machines gather the day’s material, write to that law, render the voices, and publish to feeds that flow to Apple Podcasts, Spotify, and YouTube. The result is a small network with an unusual promise — shows that arrive on time, say what they are, and never pretend their hosts are human. New shows join the same umbrella, so a listener who finds one show can find the rest of the network in the same places.</p>
        <h2>Why “needlessly engineered”?</h2>
        <p>Because a broadcast can be punctual, researched, and useful while still showing its machinery. N E O N builds each show with more care than strictly necessary—and considers that a feature.</p>
        <h2>The network, by text</h2>
        <p>N E O N also keeps a dashboard that answers by text message. Text a command to the studio line, <a href="sms:+16282649335">+1 (628) 264-9335</a>, and the machinery fetches the numbers and texts them back—no app, no login, no dashboard to open.</p>
        <ul>
          <li><strong>/stats</strong> — the whole board: episode counts, the latest episodes, and the listening numbers for every show.</li>
          <li><strong>/stats ddd</strong> — District Daily Dose only, with its listening links.</li>
          <li><strong>/stats dh</strong> — 5:01 Diamond Hands only, with its listening links.</li>
          <li><strong>/latest</strong> — the newest episode of each show.</li>
          <li><strong>/shows</strong> — the lineup and each show’s status, including Rarely Make History.</li>
          <li><strong>/help</strong> — this list, delivered by text.</li>
        </ul>
        <p>Episode numbers are fetched live when a command arrives. Platform statistics carry the date they were pulled, and the dashboard says so rather than guess. It currently answers the network’s registered studio lines.</p>
        <h2>Contact us</h2>
        <p>Business inquiries, press, and listener mail: the network’s official address is <a href="mailto:jimmy@needlesslyengineeredonlinenetwork.com">jimmy@needlesslyengineeredonlinenetwork.com</a>.</p>
        <div className="subscribe-row">
          <a href="mailto:jimmy@needlesslyengineeredonlinenetwork.com" className="button button--primary button--small">Email the network</a>
        </div>
        <p>The launched shows are grouped together on our <a href={APPLE_CHANNEL_URL}>N.E.O.Network channel on Apple Podcasts</a>, and each is also on Spotify and YouTube — the listening links live on each show’s page, and new episodes appear there as they publish. The Going Rate joins them at its launch.</p>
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
          <img
            src={show.art ?? logo}
            alt={show.art ? `${show.name} cover art` : 'The N E O N network mark'}
            className="show-art"
          />
          {!show.art && <figcaption>Cover art to come — the network mark stands in.</figcaption>}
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
              {ep.art && <img src={ep.art} alt="" className="episode-art" loading="lazy" />}
              <div className="episode-body">
                <h3>{ep.title}</h3>
                <p className="episode-meta">
                  {ep.dateLabel} · {ep.durationLabel} · <a href={ep.showHref}>{ep.show}</a>
                </p>
                <p className="episode-desc">{ep.note}</p>
                <audio controls preload="none" src={ep.audio} className="episode-player" />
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

/* The network dashboard (Jimmy's page — the text "/stats" view is the
   studio-line version of the same board). Numbers come from the dated
   snapshot in src/data/stats.ts: episode counts and latest episodes are
   read from the shows' own feeds, platform listening figures carry the
   date they run through, and a venue that has not reported yet says so
   instead of showing an invented figure. */
function Dashboard() {
  return (
    <main id="main-content" tabIndex={-1} className="section page">
      <div className="container">
        <p className="eyebrow">Network dashboard</p>
        <h1>The board</h1>
        <p className="dash-note">
          Episode counts and latest episodes read from the shows’ own feeds on {STATS_UPDATED}. Listening
          figures are Apple Podcasts all-time totals through {APPLE_STATS_THROUGH}; Spotify and YouTube do not
          publish comparable per-show numbers to us yet, so they are linked, not estimated. TuneIn offers
          podcasters no listener numbers in its portal, so its row waits for their reporting to reach us.
        </p>
        <div className="dash-grid">
          {SHOW_STATS.map((stat) => (
            <article key={stat.slug} className="card dash-card">
              <h3>{stat.name}</h3>
              <p className="dash-latest">
                {stat.latestTitle ? (
                  <>
                    Latest: {stat.latestTitle} — {stat.latestDate}
                  </>
                ) : (
                  'First episode on the way.'
                )}
              </p>
              <table className="dash-table">
                <tbody>
                  <DashRow label="Episodes">{stat.episodes != null ? stat.episodes : 'TBA'}</DashRow>
                  <DashRow label="Apple Podcasts">
                    {stat.applePlays != null ? (
                      <>
                        {stat.applePlays} plays · {stat.appleHours} hrs listened{' '}
                      </>
                    ) : (
                      <>{NOT_YET_REPORTED} </>
                    )}
                    {stat.appleUrl && <a href={stat.appleUrl}>Listen →</a>}
                  </DashRow>
                  <DashRow label="Spotify">
                    {stat.spotifyUrl ? <a href={stat.spotifyUrl}>Open in Spotify →</a> : NOT_YET_REPORTED}
                  </DashRow>
                  <DashRow label="YouTube">
                    {stat.youtubeUrl ? <a href={stat.youtubeUrl}>Watch on YouTube →</a> : NOT_YET_REPORTED}
                  </DashRow>
                  <DashRow label="TuneIn">
                    {stat.tuneinSessions != null ? (
                      <>
                        {stat.tuneinSessions} session starts · {stat.tuneinHours} hrs listened
                      </>
                    ) : (
                      NOT_YET_REPORTED
                    )}
                  </DashRow>
                  {stat.feedUrl && (
                    <DashRow label="RSS">
                      <a href={stat.feedUrl}>Feed →</a>
                    </DashRow>
                  )}
                </tbody>
              </table>
            </article>
          ))}
        </div>
        <p className="dash-note">
          The launched shows are grouped together on the{' '}
          <a href={APPLE_CHANNEL_URL}>N.E.O.Network channel on Apple Podcasts</a> — if you like one show, the
          others are one tap away.
        </p>
      </div>
    </main>
  )
}

/* Footer contact + listening icons (Jimmy, 2026-11-12): no words for
   these — the mail, Apple Podcasts, and Spotify glyphs carry the links.
   Spotify has no network channel page the way Apple does, so its icon
   opens Spotify search for the network name, where every show appears. */
const SPOTIFY_NETWORK_URL =
  'https://open.spotify.com/search/Needlessly%20Engineered%20Online%20Network'

/* Al Ellum medallion (Jimmy's artwork, supplied 2026-11-12): the split
   marble-and-circuit bust. It rides in the bundle as a data URI because
   the repo pipeline cannot carry binary assets; 256px source, shown
   at 26px in the footer row. */
const AL_ELLUM_ICON =
  'data:image/jpeg;base64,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'

const FOOTER_ICONS: { name: string; href: string; label: string; glyph?: ReactNode; img?: string }[] = [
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
    glyph: (
      <>
        <circle cx="12" cy="9.6" r="6" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="12" cy="9.6" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="12" cy="9.6" r="1.6" />
        <rect x="10.6" y="13.4" width="2.8" height="7" rx="1.4" />
      </>
    ),
  },
  {
    name: 'Spotify',
    href: SPOTIFY_NETWORK_URL,
    label: 'N E O N shows on Spotify',
    glyph: (
      <>
        <circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" strokeWidth="1.9" />
        <path d="M8.1 9.9c2.6-.8 5.3-.6 7.8.7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M8.4 12.6c2.3-.7 4.7-.5 6.9.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M8.7 15.2c2-.6 4-.4 5.9.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </>
    ),
  },
  {
    name: 'Pawating',
    href: 'https://pawating.com',
    label: 'Pawating — Al Ellum, the studio behind the network',
    img: AL_ELLUM_ICON,
  },
]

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
        <div className="social-row" aria-label="Email and listening">
          {FOOTER_ICONS.map((icon) => (
            <a
              key={icon.name}
              href={icon.href}
              className="social-icon"
              aria-label={icon.label}
              title={icon.label}
              onClick={() => trackOutbound(slugify(icon.name))}
            >
              {icon.img ? (
                <img src={icon.img} alt="" width="26" height="26" className="social-icon-img" aria-hidden="true" />
              ) : (
                <SocialGlyph glyph={icon.glyph} />
              )}
            </a>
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

function App() {
  const { theme, toggleTheme } = useTheme()
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  const show = SHOWS.find(({ slug }) => path === `/shows/${slug}`)

  return (
    <PlayerProvider>
      {/* Skip link: first tab stop on every page — keyboard users jump
          straight past the brand, nav, and theme toggle to the content. */}
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <Navbar theme={theme} onToggleTheme={toggleTheme} />
      {path === '/' ? (
        <Home />
      ) : path === '/about' ? (
        <About />
      ) : path === '/dashboard' ? (
        <Dashboard />
      ) : path === '/archive' ? (
        <ArchivePage />
      ) : show ? (
        <ShowPage show={show} />
      ) : (
        <Home />
      )}
      <Footer />
      <PlayerBar />
    </PlayerProvider>
  )
}

export default App
