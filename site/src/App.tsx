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
    feed: 'https://neon.pawating.com/district-daily-dose/feed.xml',
    page: 'https://neon.pawating.com/district-daily-dose/',
  },
  {
    slug: '501-diamond-hands',
    name: '5:01 Diamond Hands',
    schedule: 'Weekdays at 5:01 AM and 5:01 PM ET',
    hosts: "Sterling, with Dee's Culture Scan",
    description: 'A twice-daily markets show about investing, business, market mechanics, and meme culture.',
    details: [
      '5:01 Diamond Hands follows the markets before the opening bell and after the closing bell. Sterling and Dee cover the numbers, the day’s defining story, market mechanics, business, winners and losers, and the culture moving alongside the tape.',
      'Every weekday includes a 5:01 AM and 5:01 PM ET edition under one shared episode count. GameStop Watch remains a recurring part of the show. The program explains markets and does not provide financial advice.',
    ],
    feed: 'https://neon.pawating.com/501-diamond-hands/feed.xml',
    page: 'https://neon.pawating.com/501-diamond-hands/',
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
    feed: null,
    page: null,
  },
] as const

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
                <div className="card-body">
                  <p className="show-schedule">{show.schedule}</p>
                  <h3>{show.name}</h3>
                  {show.hosts && <p className="show-hosts">{show.hosts}</p>}
                  <p>{show.description}</p>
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
        <p>N E O N treats its machine-made nature as part of its identity. The network’s voices are helpful, procedural, and composed—more early robotics than imitation human. Every program is built around a clear editorial promise and a dependable publishing schedule.</p>
        <p>The network currently covers markets with <a href="/shows/501-diamond-hands/">5:01 Diamond Hands</a>, Washington sports with <a href="/shows/district-daily-dose/">District Daily Dose</a>, and women’s history with <a href="/shows/rarely-make-history/">Rarely Make History</a>.</p>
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
      </article>
    </main>
  )
}

function ShowPage({ show }: { show: (typeof SHOWS)[number] }) {
  return (
    <main className="section page">
      <article className="container article">
        <p className="eyebrow">{show.schedule}</p>
        <h1>{show.name}</h1>
        {show.hosts && <p className="show-hosts">Hosted by {show.hosts}</p>}
        <p className="lede">{show.description}</p>
        {show.details.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        {show.feed && <a href={show.feed} className="button button--primary">RSS feed</a>}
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
