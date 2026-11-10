import { useEffect, useState } from 'react'
import logo from './assets/neon-logo.png'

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
    apple: null,
    spotify: 'https://open.spotify.com/show/3Ip2SHWNetCsYmkmjhGKqx',
    youtube: 'https://www.youtube.com/playlist?list=PLDrhTIa2lLuI',
  },
  {
    slug: 'rarely-make-history',
    name: 'Rarely Make History',
    schedule: 'Daily at noon ET',
    hosts: null,
    description: 'A daily history show about the women whose choices, work, and resistance changed the world.',
    details: [
      'Rarely Make History tells the stories of women who shaped history, including people whose influence has been minimized, misunderstood, or left out of familiar accounts.',
      'Inspired by the idea that well-behaved women seldom make history, each daily noon edition centers a woman, a moment, and the wider world that made her actions matter.',
    ],
    art: 'https://neon.pawating.com/rarely-make-history/show-cover.jpg',
    feed: null,
    page: null,
    apple: null,
    spotify: null,
    youtube: null,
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
        <p className="lede">N E O N stands for the Needlessly Engineered Online Network: an independent, openly AI-made podcast network.</p>
        <figure className="about-art">
          <img src={logo} alt="The N E O N satellite-and-N network mark" />
          <figcaption>The network mark: one satellite, one diamond, one letter at a time.</figcaption>
        </figure>
        <p>N E O N treats its machine-made nature as part of its identity. The network’s voices are helpful, procedural, and composed—more early robotics than imitation human. Every program is built around a clear editorial promise and a dependable publishing schedule.</p>
        <p>The network currently covers markets with <a href="/shows/501-diamond-hands/">5:01 Diamond Hands</a>, Washington sports with <a href="/shows/district-daily-dose/">District Daily Dose</a>, women’s history with <a href="/shows/rarely-make-history/">Rarely Make History</a>, and true crime with <a href="/shows/unsuspected-killers/">Unsuspected Killers</a>, one case from the record every Saturday at 8:00 PM ET.</p>
        <h2>Why “needlessly engineered”?</h2>
        <p>Because a broadcast can be punctual, researched, and useful while still showing its machinery. N E O N builds each show with more care than strictly necessary—and considers that a feature.</p>
        <h2>The network, by text</h2>
        <p>N E O N also keeps a dashboard that answers by text message. Text a command to the studio line, +1 (628) 264-9335, and the machinery fetches the numbers and texts them back—no app, no login, no dashboard to open.</p>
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
          <a href="https://www.youtube.com/@N.E.O.Network" className="button button--ghost button--small">YouTube</a>
          <a href="https://www.tiktok.com/@needlesslyengineered" className="button button--ghost button--small">TikTok</a>
        </div>
        <p>Every show is on Apple Podcasts, Spotify, and YouTube — the listening links live on each show’s page, and new episodes appear there as they publish.</p>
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

function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <img src={logo} alt="" width="32" height="32" />
          <span>{SITE_NAME}</span>
        </div>
        <div className="footer-links">
          <a href="mailto:jimmy@needlesslyengineeredonlinenetwork.com">Email</a>
          <a href="https://www.youtube.com/@N.E.O.Network">YouTube</a>
          <a href="https://www.tiktok.com/@needlesslyengineered">TikTok</a>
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
      {path === '/' ? <Home /> : path === '/about' ? <About /> : show ? <ShowPage show={show} /> : <Home />}
      <Footer />
    </>
  )
}

export default App
