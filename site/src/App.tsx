import logo from './assets/neon-logo.png'

const SITE_NAME = 'N E O N'
const SITE_LONG_NAME = 'Needlessly Engineered Online Network'

const SHOWS = [
  {
    name: 'District Daily Dose',
    schedule: 'Daily at 8:00 AM ET',
    hosts: 'Sonny and Coach',
    description:
      'DC sports every morning: the Redskins, Bullets, Capitals, and Nationals, with the numbers doing the talking.',
    feed: 'https://neon.pawating.com/district-daily-dose/feed.xml',
  },
  {
    name: '5:01 Diamond Hands',
    schedule: 'Weekdays at 5:01 AM and 5:01 PM ET',
    hosts: "Sterling, with Dee's Culture Scan",
    description:
      'Markets, investing, and meme culture from the robots watching the tape. Education and entertainment—never financial advice and never a pick.',
    feed: 'https://neon.pawating.com/501-diamond-hands/feed.xml',
  },
]

function Navbar() {
  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <a href="#top" className="brand" aria-label={`${SITE_NAME} home`}>
          <img src={logo} alt="" width="40" height="40" />
          <span>{SITE_NAME}</span>
        </a>
        <nav className="nav-menu" aria-label="Main navigation">
          <a href="#shows" className="nav-link">Shows</a>
          <a href="#about" className="nav-link">About</a>
        </nav>
      </div>
    </header>
  )
}

function Hero() {
  return (
    <main id="top">
      <section className="hero">
        <div className="container">
          <img src={logo} alt="" className="hero-logo" />
          <div className="hero-copy">
            <p className="eyebrow">The {SITE_LONG_NAME}</p>
            <h1>{SITE_NAME}</h1>
            <p className="tagline">
              Robot-made radio, stated openly. Helpful early machines making
              shows with more care than strictly necessary.
            </p>
            <div className="hero-actions">
              <a href="#shows" className="button button--primary">Meet the shows</a>
              <a href="#about" className="button button--ghost">About the network</a>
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
                  <p className="show-hosts">{show.hosts}</p>
                  <p>{show.description}</p>
                  <a href={show.feed} className="button button--small button--text">
                    RSS feed →
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <div className="plate plate--sky" aria-hidden="true" />

      <section id="about" className="section about">
        <div className="container about-inner">
          <p className="eyebrow">Call sign: {SITE_NAME}</p>
          <h2>The robots are the point.</h2>
          <p>
            {SITE_LONG_NAME} is a network of openly AI-made shows. The hosts,
            producers, and machinery do not pretend to be human. They show up,
            do the work, and identify the station one letter at a time.
          </p>
        </div>
      </section>

      <div className="plate plate--works" aria-hidden="true" />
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
  return (
    <>
      <Navbar />
      <Hero />
      <Footer />
    </>
  )
}

export default App
