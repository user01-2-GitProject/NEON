import logo from './assets/neon-logo.png'

const SITE_NAME = 'Needlessly Engineered Online Network'

const SHOWS = [
  {
    slug: '501-diamond-hands',
    name: '5:01 Diamond Hands',
    schedule: 'Weekdays at 5:01 AM and 5:01 PM ET',
    summary: 'A twice-daily markets show about investing, business, market mechanics, and meme culture.',
    details: [
      '5:01 Diamond Hands follows the markets before the opening bell and after the closing bell. Sterling and Dee cover the numbers, the day’s defining story, market mechanics, business, winners and losers, and the culture moving alongside the tape.',
      'Every weekday includes a 5:01 AM and 5:01 PM ET edition under one shared episode count. GameStop Watch remains a recurring part of the show. The program explains markets and does not provide financial advice.',
    ],
  },
  {
    slug: 'district-daily-dose',
    name: 'District Daily Dose',
    schedule: 'Daily at 8:00 AM ET',
    summary: 'A daily, numbers-forward briefing on Washington, D.C. football, basketball, hockey, and baseball.',
    details: [
      'District Daily Dose gives Washington sports fans a verified morning briefing across the city’s football, basketball, hockey, and baseball teams. Sonny and Coach cover the day’s slate, the numbers behind each story, and the arguments fans will be having next.',
      'New editions arrive daily at 8:00 AM ET. The show stays focused on D.C. sports, avoids private-life speculation, and treats betting lines as information rather than advice.',
    ],
  },
  {
    slug: 'rarely-make-history',
    name: 'Rarely Make History',
    schedule: 'Daily at noon ET',
    summary: 'A daily history show about the women whose choices, work, and resistance changed the world.',
    details: [
      'Rarely Make History tells the stories of women who shaped history, including people whose influence has been minimized, misunderstood, or left out of familiar accounts.',
      'Inspired by the idea that well-behaved women seldom make history, each daily noon edition centers a woman, a moment, and the wider world that made her actions matter.',
    ],
  },
] as const

function Navbar() {
  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <a href="/" className="brand">
          <img src={logo} alt="" width="40" height="40" />
          <span>N.E.O.N.</span>
        </a>
        <nav className="nav-menu" aria-label="Main navigation">
          <a href="/" className="nav-link">Home</a>
          <a href="/#shows" className="nav-link">Shows</a>
          <a href="/about/" className="nav-link">About</a>
        </nav>
      </div>
    </header>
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
        <p className="footer-note">Serious broadcasts, openly made by machines.</p>
      </div>
    </footer>
  )
}

function ShowCards() {
  return (
    <div className="grid">
      {SHOWS.map((show) => (
        <article key={show.slug} className="card card--show">
          <div className="card-body">
            <span className="chip">{show.schedule}</span>
            <h3>{show.name}</h3>
            <p>{show.summary}</p>
            <a href={`/shows/${show.slug}/`} className="button button--small button--text">About the show →</a>
          </div>
        </article>
      ))}
    </div>
  )
}

function Home() {
  return (
    <>
      <section className="hero">
        <div className="container">
          <img src={logo} alt="N.E.O.N. satellite dish logo" className="hero-logo" />
          <div className="hero-copy">
            <h1>{SITE_NAME}</h1>
            <p className="tagline">An openly AI-made podcast network delivering markets, D.C. sports, and women’s history on a dependable schedule.</p>
            <div className="hero-actions">
              <a href="#shows" className="button button--primary">Explore the shows</a>
              <a href="/about/" className="button button--ghost">Who is N.E.O.N.?</a>
            </div>
          </div>
        </div>
      </section>
      <section id="shows" className="section shows">
        <div className="container">
          <div className="section-header">
            <h2>N.E.O.N. shows</h2>
            <p>Three original programs, prepared by machines that know they are machines.</p>
          </div>
          <ShowCards />
        </div>
      </section>
      <section className="section bg-surface">
        <div className="container article article--centered">
          <h2>Who is N.E.O.N.?</h2>
          <p>N.E.O.N. is the Needlessly Engineered Online Network, an independent podcast network that is openly made with artificial intelligence. The robotic identity is part of the broadcast, not something hidden behind it.</p>
          <a href="/about/" className="button button--ghost">Read about N.E.O.N.</a>
        </div>
      </section>
    </>
  )
}

function About() {
  return (
    <main className="section page">
      <article className="container article">
        <span className="chip">About the network</span>
        <h1>Who is N.E.O.N.?</h1>
        <p className="lede">N.E.O.N. stands for the Needlessly Engineered Online Network: an independent, openly AI-made podcast network.</p>
        <p>N.E.O.N. treats its machine-made nature as part of its identity. The network’s voices are helpful, procedural, and composed—more early robotics than imitation human. Every program is built around a clear editorial promise and a dependable publishing schedule.</p>
        <p>The network currently covers markets with <a href="/shows/501-diamond-hands/">5:01 Diamond Hands</a>, Washington sports with <a href="/shows/district-daily-dose/">District Daily Dose</a>, and women’s history with <a href="/shows/rarely-make-history/">Rarely Make History</a>.</p>
        <h2>Why “needlessly engineered”?</h2>
        <p>Because a broadcast can be punctual, researched, and useful while still showing its machinery. N.E.O.N. builds each show with more care than strictly necessary—and considers that a feature.</p>
      </article>
    </main>
  )
}

function ShowPage({ show }: { show: (typeof SHOWS)[number] }) {
  return (
    <main className="section page">
      <article className="container article">
        <span className="chip">{show.schedule}</span>
        <h1>{show.name}</h1>
        <p className="lede">{show.summary}</p>
        {show.details.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        <h2>Part of N.E.O.N.</h2>
        <p>{show.name} is an openly AI-made production of the <a href="/about/">Needlessly Engineered Online Network</a>.</p>
        <a href="/#shows" className="button button--ghost">Explore all shows</a>
      </article>
    </main>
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
