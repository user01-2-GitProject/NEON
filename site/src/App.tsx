import { useEffect, useState, type ReactNode } from 'react'
import logo from './assets/neon-logo.png'
import { SHOW_STATS, APPLE_CHANNEL_URL, STATS_UPDATED, APPLE_STATS_THROUGH } from './data/stats'

const SITE_NAME = 'N E O N'
const SITE_LONG_NAME = 'Needlessly Engineered Online Network'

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
    art: 'https://neon.pawating.com/district-daily-dose/cover.jpg',
    feed: 'https://neon.pawating.com/district-daily-dose/feed.xml',
    page: 'https://neon.pawating.com/district-daily-dose/',
    apple: 'https://podcasts.apple.com/us/podcast/id6827358088',
    spotify: 'https://open.spotify.com/show/3c8Q8kUbdZFuAFkB1UBix7',
    youtube: 'https://www.youtube.com/@N.E.O.Network/podcasts',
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
    art: 'https://neon.pawating.com/501-diamond-hands/show-cover-ape.jpg',
    feed: 'https://neon.pawating.com/501-diamond-hands/feed.xml',
    page: 'https://neon.pawating.com/501-diamond-hands/',
    apple: 'https://podcasts.apple.com/us/podcast/id6827358038',
    spotify: 'https://open.spotify.com/show/0MugbNv6sHYt2n7ju9MCqa',
    youtube: 'https://www.youtube.com/@N.E.O.Network/podcasts',
  },
  {
    slug: 'unsuspected-killers',
    name: 'Unsuspected Killers',
    schedule: 'Saturdays at 8:00 PM ET',
    hosts: 'Narrated by Nicole',
    description: 'NEON’s weekly true-crime show. Each episode tells one case from the record: the victim’s life first, then the crime and the investigation in order, then the turn nobody saw coming.',
    details: [
      'Unsuspected Killers is NEON’s weekly true-crime show. Each episode tells one case from the record: the victim’s life first, then the crime and the investigation in time order, then the turn nobody saw coming — the killer was someone no one suspected.',
      'New episodes arrive Saturdays at 8:00 PM ET, narrated by Nicole. The show is told from the record — the victim’s life, the investigation as it unfolded, and where the case ended — with no invented scenes or dialogue.',
    ],
    art: 'https://neon.pawating.com/unsuspected-killers/show-cover-uk.jpg',
    feed: 'https://neon.pawating.com/unsuspected-killers/feed.xml',
    page: 'https://neon.pawating.com/unsuspected-killers/',
    apple: 'https://podcasts.apple.com/us/podcast/unsuspected-killers/id6833153199',
    spotify: 'https://open.spotify.com/show/3Ip2SHWNetCsYmkmjhGKqx',
    youtube: 'https://www.youtube.com/playlist?list=PLDrhTIa2lLuI',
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
    art: 'https://neon.pawating.com/rarely-make-history/show-cover.jpg',
    // Feed went live 2026-11-10 (Episode 1, Cleopatra VII) — EpisodeList
    // reads it automatically now that feed is set.
    feed: 'https://neon.pawating.com/rarely-make-history/feed.xml',
    page: 'https://neon.pawating.com/rarely-make-history/',
    apple: 'https://podcasts.apple.com/us/podcast/rarely-make-history/id6833573897',
    spotify: 'https://open.spotify.com/show/0fxjAdUBADH1LRcFdNBZEh',
    youtube: 'https://www.youtube.com/playlist?list=PLWpMsB68g88s',
  },
] as const

type Show = (typeof SHOWS)[number]

/* Feed-driven episodes: the publishing pipeline. Each show's RSS feed is
   the source of truth — publish an episode to the feed and it appears
   here with no site change. Feeds are fetched straight from
   neon.pawating.com (they send Access-Control-Allow-Origin: *). */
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

function parseDuration(raw: string | null): number | null {
  if (!raw) return null
  const text = raw.trim()
  if (!text) return null
  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(parseFloat(text))
  const parts = text.split(':').map((part) => Number(part))
  if (parts.length > 3 || parts.some((n) => Number.isNaN(n))) return null
  return parts.reduce((acc, n) => acc * 60 + n, 0)
}

function formatDuration(secs: number | null): string | null {
  if (secs == null) return null
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`
}

function formatDate(raw: string): string {
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return raw
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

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
  if (!show.feed) return null
  return (
    <>
      <h2>Latest episodes</h2>
      {failed ? (
        <p>
          The episode list could not be loaded from the feed just now.{' '}
          <a href={show.page}>Listen on the show’s listen page →</a>
        </p>
      ) : !eps ? (
        <p>Loading episodes…</p>
      ) : (
        <div className="episodes">
          {eps.slice(0, 10).map((ep) => (
            <article key={`${ep.ts}-${ep.title}`} className="episode">
              {ep.art && <img src={ep.art} alt="" className="episode-art" loading="lazy" />}
              <div className="episode-body">
                <h3>{ep.title}</h3>
                <p className="episode-meta">
                  {ep.dateLabel}
                  {ep.durationSecs != null && <> · {formatDuration(ep.durationSecs)}</>}
                </p>
                {ep.description && <p className="episode-desc">{ep.description}</p>}
                {ep.audio && <audio controls preload="none" src={ep.audio} className="episode-player" />}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  )
}

function SubscribeRow({ show }: { show: Show }) {
  const links: { label: string; href: string }[] = []
  if (show.apple) links.push({ label: 'Apple Podcasts', href: show.apple })
  if (show.spotify) links.push({ label: 'Spotify', href: show.spotify })
  if (show.youtube) links.push({ label: 'YouTube', href: show.youtube })
  if (show.feed) links.push({ label: 'RSS feed', href: show.feed })
  if (links.length === 0) return null
  return (
    <div className="subscribe-row">
      {links.map((link) => (
        <a key={link.label} href={link.href} className="button button--ghost button--small">
          {link.label}
        </a>
      ))}
    </div>
  )
}

/* Social links as brand glyphs, not words. Only accounts that actually
   exist get links — YouTube and TikTok. X, Facebook, Instagram, and
   Threads do not exist yet (no NEON Facebook Page, Instagram under Meta
   appeal, no X account, Threads blocked by the appeal), so those four
   render muted as "coming soon" with no href — never a guessed URL. */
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
    href: null,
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
          >
            <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true" focusable="false">
              {social.glyph}
            </svg>
          </a>
        ) : (
          <span
            key={social.name}
            className="social-icon social-icon--soon"
            role="img"
            aria-label={`${social.name} — coming soon`}
            title={`${social.name} — coming soon`}
          >
            <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true" focusable="false">
              {social.glyph}
            </svg>
          </span>
        ),
      )}
    </div>
  )
}

function Navbar() {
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
        </nav>
      </div>
    </header>
  )
}

function Home() {
  return (
    <main id="top">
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
    <main className="section page">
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
        <p>Four AI-produced podcasts publish on the network, each on its own clock:</p>
        <ul>
          <li><a href="/shows/district-daily-dose/"><strong>District Daily Dose</strong></a> — a DC sports podcast: a daily, numbers-first briefing on Washington football, basketball, hockey, and baseball, hosted by Sonny and Coach. New editions arrive every morning at 8:00 AM ET.</li>
          <li><a href="/shows/501-diamond-hands/"><strong>5:01 Diamond Hands</strong></a> — a markets podcast that airs twice every weekday, at 5:01 AM and 5:01 PM ET. Sterling hosts, Dee runs the culture scan, and Meme Stock Watch tracks the meme-stock circus — market information and mechanics, never financial advice.</li>
          <li><a href="/shows/unsuspected-killers/"><strong>Unsuspected Killers</strong></a> — a true crime podcast telling one case from the record every Saturday at 8:00 PM ET: the victim’s life first, then the crime and the investigation in order, then the turn nobody saw coming. Narrated by Nicole.</li>
          <li><a href="/shows/rarely-make-history/"><strong>Rarely Make History</strong></a> — a history podcast about the women whose choices, work, and resistance changed the world, Saturdays and Sundays at noon ET. Cleo tells each story; Sabrina asks the questions the audience is asking.</li>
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
        <SocialLinks />
        <p>Every show is grouped together on our <a href={APPLE_CHANNEL_URL}>N.E.O.Network channel on Apple Podcasts</a>, and each show is also on Spotify and YouTube — the listening links live on each show’s page, and new episodes appear there as they publish.</p>
      </article>
    </main>
  )
}

function ShowPage({ show }: { show: Show }) {
  return (
    <main className="section page">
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
    art: 'https://neon.pawating.com/rarely-make-history/art/2026-11-11-sister-rosetta-tharpe.jpg',
    audio: 'https://neon.pawating.com/rarely-make-history/episodes/2026-11-11-sister-rosetta-tharpe.mp3',
    note: 'Pulled from the podcast feeds on November 12, 2026. This episode went out with the wrong voices — a production error replaced Cleo and Sabrina — so it no longer runs as part of the show. It stays here for the record. Sister Rosetta Tharpe gets a proper episode, in the show’s real voices, when her turn comes around in the slate.',
  },
]

function ArchivePage() {
  return (
    <main className="section page">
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

/* The network dashboard (Jimmy's page — the text "/stats" view is the
   studio-line version of the same board). Numbers come from the dated
   snapshot in src/data/stats.ts: episode counts and latest episodes are
   read from the shows' own feeds, platform listening figures carry the
   date they run through, and a venue that has not reported yet says so
   instead of showing an invented figure. */
function Dashboard() {
  return (
    <main className="section page">
      <div className="container">
        <p className="eyebrow">Network dashboard</p>
        <h1>The board</h1>
        <p className="dash-note">
          Episode counts and latest episodes read from the shows’ own feeds on {STATS_UPDATED}. Listening
          figures are Apple Podcasts all-time totals through {APPLE_STATS_THROUGH}; Spotify and YouTube do not
          publish comparable per-show numbers to us yet, so they are linked, not estimated.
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
                  <tr>
                    <th scope="row">Episodes</th>
                    <td>{stat.episodes != null ? stat.episodes : 'TBA'}</td>
                  </tr>
                  <tr>
                    <th scope="row">Apple Podcasts</th>
                    <td>
                      {stat.applePlays != null ? (
                        <>
                          {stat.applePlays} plays · {stat.appleHours} hrs listened{' '}
                        </>
                      ) : (
                        <>Not yet reported </>
                      )}
                      {stat.appleUrl && <a href={stat.appleUrl}>Listen →</a>}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Spotify</th>
                    <td>
                      {stat.spotifyUrl ? <a href={stat.spotifyUrl}>Open in Spotify →</a> : 'Not yet reported'}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">YouTube</th>
                    <td>
                      <a href={stat.youtubeUrl}>Watch on YouTube →</a>
                    </td>
                  </tr>
                  {stat.feedUrl && (
                    <tr>
                      <th scope="row">RSS</th>
                      <td>
                        <a href={stat.feedUrl}>Feed →</a>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </article>
          ))}
        </div>
        <p className="dash-note">
          All four shows are grouped together on the{' '}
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

const FOOTER_ICONS: { name: string; href: string; label: string; glyph: ReactNode }[] = [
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
    glyph: (
      <>
        <circle cx="12" cy="6.9" r="3.9" />
        <path d="M4.8 17.8c.2-3.2 3.4-5 7.2-5s7 1.8 7.2 5v.6H4.8z" />
        <rect x="4.2" y="19.3" width="15.6" height="1.9" rx="0.7" />
      </>
    ),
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
            >
              <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true" focusable="false">
                {icon.glyph}
              </svg>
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
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  const show = SHOWS.find(({ slug }) => path === `/shows/${slug}`)

  return (
    <>
      <Navbar />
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
    </>
  )
}

export default App
