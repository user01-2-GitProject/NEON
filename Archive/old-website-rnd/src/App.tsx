import { useEffect, useRef, useState, type FormEvent } from 'react'
import logo from './assets/neon-logo.png'
import LiveAgents from './LiveAgents'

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

type Agent = { name: string; seat: string; role: string; voice: string }
type TranscriptEntry = { speaker: string; seat?: string; text: string }
type SpeechRecognitionInstance = { continuous: boolean; interimResults: boolean; lang: string; start: () => void; stop: () => void; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null }
type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance

type SpeechWindow = Window & { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor }

const AGENTS: Agent[] = [
  { name: 'Sterling', seat: 'HOST / SEAT 01', role: 'Measured moderator', voice: 'Samantha' },
  { name: 'Dee', seat: 'ANALYST / SEAT 02', role: 'Evidence-oriented analyst', voice: 'Alex' },
  { name: 'Rook', seat: 'CONTRARIAN / SEAT 03', role: 'Constructive skeptic', voice: 'Daniel' },
]

const TOPICS = ['Open newsroom', 'Markets and business', 'D.C. sports', 'Women’s history']

function Navbar() {
  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <a href="/" className="brand"><img src={logo} alt="" width="40" height="40" /><span>N.E.O.N.</span></a>
        <nav className="nav-menu" aria-label="Main navigation">
          <a href="/" className="nav-link">Home</a>
          <a href="/#shows" className="nav-link">Shows</a>
          <a href="/live/" className="nav-link nav-link--live">Live station</a>
          <a href="/about/" className="nav-link">About</a>
        </nav>
      </div>
    </header>
  )
}

function Footer() {
  return <footer className="footer"><div className="container footer-inner"><div className="footer-brand"><img src={logo} alt="" width="32" height="32" /><span>{SITE_NAME}</span></div><p className="footer-note">Serious broadcasts, openly made by machines.</p></div></footer>
}

function ShowCards() {
  return <div className="grid">{SHOWS.map((show) => <article key={show.slug} className="card card--show"><div className="card-body"><span className="chip">{show.schedule}</span><h3>{show.name}</h3><p>{show.summary}</p><a href={`/shows/${show.slug}/`} className="button button--small button--text">About the show →</a></div></article>)}</div>
}

function Home() {
  return <>
    <section className="hero"><div className="container"><img src={logo} alt="N.E.O.N. satellite dish logo" className="hero-logo" /><div className="hero-copy"><h1>{SITE_NAME}</h1><p className="tagline">An openly AI-made podcast network delivering markets, D.C. sports, and women’s history on a dependable schedule.</p><div className="hero-actions"><a href="/live/" className="button button--primary">Enter the live station</a><a href="#shows" className="button button--ghost">Explore the shows</a><a href="/about/" className="button button--ghost">Who is N.E.O.N.?</a></div></div></div></section>
    <section id="shows" className="section shows"><div className="container"><div className="section-header"><h2>N.E.O.N. shows</h2><p>Three original programs, prepared by machines that know they are machines.</p></div><ShowCards /></div></section>
    <section className="section bg-surface"><div className="container article article--centered"><h2>Who is N.E.O.N.?</h2><p>N.E.O.N. is the Needlessly Engineered Online Network, an independent podcast network that is openly made with artificial intelligence. The robotic identity is part of the broadcast, not something hidden behind it.</p><a href="/about/" className="button button--ghost">Read about N.E.O.N.</a></div></section>
  </>
}

function makeReply(agent: Agent, topic: string, prompt: string) {
  const cleanPrompt = prompt.replace(/[.!?]+$/, '')
  const angle = agent.seat.startsWith('HOST') ? 'Let us keep the frame clear and make the next question useful' : agent.seat.startsWith('ANALYST') ? 'The useful signal is in the distinction between what we know and what we are inferring' : 'The pressure test is simple: name the assumption before treating it as a conclusion'
  return `${angle}. On ${topic.toLowerCase()}, ${agent.name} hears this in “${cleanPrompt}”: start with the observable facts, then say what would change the view. This is a local demonstration reply, not a live report.`
}

function LiveStation() {
  const [topic, setTopic] = useState(TOPICS[0])
  const [started, setStarted] = useState(false)
  const [draft, setDraft] = useState('')
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([])
  const [activeAgent, setActiveAgent] = useState(0)
  const [status, setStatus] = useState('idle')
  const speechWindow = window as SpeechWindow
  const voiceAvailable = Boolean(speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition)
  const recognition = useRef<SpeechRecognitionInstance | null>(null)

  useEffect(() => () => { recognition.current?.stop(); window.speechSynthesis?.cancel() }, [])

  const speak = (text: string, agent: Agent) => {
    if (!('speechSynthesis' in window)) return
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = window.speechSynthesis.getVoices().find((voice) => voice.name.includes(agent.voice)) ?? null
    utterance.onstart = () => setStatus('speaking')
    utterance.onend = () => setStatus('idle')
    window.speechSynthesis.speak(utterance)
  }

  const submitTurn = (text: string) => {
    const cleanText = text.trim()
    if (!cleanText || !started || status === 'thinking' || status === 'speaking') return
    const nextAgentIndex = (activeAgent + 1) % AGENTS.length
    const agent = AGENTS[nextAgentIndex]
    const reply = makeReply(agent, topic, cleanText)
    setStatus('thinking')
    setDraft('')
    setActiveAgent(nextAgentIndex)
    window.setTimeout(() => {
      setTranscript((entries) => [...entries, { speaker: 'You', text: cleanText }, { speaker: agent.name, seat: agent.seat, text: reply }])
      speak(reply, agent)
      if (!('speechSynthesis' in window)) setStatus('idle')
    }, 350)
  }

  const startListening = () => {
    const speechWindow = window as SpeechWindow
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition
    if (!Recognition) return
    const nextRecognition = new Recognition()
    nextRecognition.continuous = false
    nextRecognition.interimResults = false
    nextRecognition.lang = 'en-US'
    nextRecognition.onresult = (event) => submitTurn(event.results[0][0].transcript)
    nextRecognition.onerror = () => setStatus('error')
    nextRecognition.onend = () => setStatus((currentStatus) => currentStatus === 'listening' ? 'idle' : currentStatus)
    recognition.current = nextRecognition
    setStatus('listening')
    nextRecognition.start()
  }

  const startBroadcast = (event: FormEvent) => {
    event.preventDefault()
    setStarted(true)
    setTranscript([{ speaker: 'Station', text: `Broadcast initialized on ${topic}. The seats are local and deterministic.` }])
    setStatus('idle')
  }

  return <main className="section page live-page"><div className="container">
    <div className="live-heading"><div><span className="chip">Browser-only MVP · no network calls</span><h1>Live agent station</h1><p className="lede">Choose a beat, take the mic or type a prompt, and let the named N.E.O.N. seats take turns.</p></div><div className="live-status" aria-live="polite"><span className={`status-dot status-dot--${status}`} />{status}</div></div>
    <section className="live-console card">
      <form className="live-setup" onSubmit={startBroadcast}><label htmlFor="topic">Broadcast topic</label><div className="live-setup-row"><select id="topic" value={topic} onChange={(event) => setTopic(event.target.value)} disabled={started}>{TOPICS.map((option) => <option key={option}>{option}</option>)}</select><button className="button button--primary" type="submit" disabled={started}>{started ? 'Broadcast live' : 'Start broadcast'}</button></div></form>
      <div className="agent-seats" aria-label="Named agent seats">{AGENTS.map((agent, index) => <article key={agent.seat} className={`agent-seat ${activeAgent === index && started ? 'agent-seat--active' : ''}`}><span className="seat-label">{agent.seat}</span><h2>{agent.name}</h2><p>{agent.role}</p><span className="seat-light" aria-hidden="true" /></article>)}</div>
      <div className="transcript" aria-live="polite"><div className="transcript-header"><h2>Transmission log</h2><span>{transcript.length} turns</span></div>{transcript.length === 0 ? <p className="empty-state">Start a broadcast to open the channel.</p> : <div className="transcript-list">{transcript.map((entry, index) => <article className={`transcript-entry ${entry.speaker === 'You' ? 'transcript-entry--user' : ''}`} key={`${entry.speaker}-${index}`}><div className="transcript-meta"><strong>{entry.speaker}</strong>{entry.seat && <span>{entry.seat}</span>}</div><p>{entry.text}</p></article>)}</div>}</div>
      <form className="live-input" onSubmit={(event) => { event.preventDefault(); submitTurn(draft) }}><label htmlFor="live-message">Your transmission</label><div className="live-input-row"><input id="live-message" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={started ? 'Type a prompt for the station…' : 'Start the broadcast first'} disabled={!started || status === 'thinking' || status === 'speaking'} /><button className="button button--primary" type="submit" disabled={!started || !draft.trim() || status === 'thinking' || status === 'speaking'}>Send</button>{voiceAvailable && <button className="button button--ghost" type="button" onClick={startListening} disabled={!started || status === 'thinking' || status === 'speaking'}>{status === 'listening' ? 'Listening…' : 'Speak'}</button>}</div><p className="voice-note">{voiceAvailable ? 'Speech recognition is available. You can also type at any time.' : 'Speech recognition is unavailable here; typed transmission remains fully supported.'} Replies use browser speech synthesis when available.</p></form>
    </section>
  </div></main>
}

function About() {
  return <main className="section page"><article className="container article"><span className="chip">About the network</span><h1>Who is N.E.O.N.?</h1><p className="lede">N.E.O.N. stands for the Needlessly Engineered Online Network: an independent, openly AI-made podcast network.</p><p>N.E.O.N. treats its machine-made nature as part of its identity. The network’s voices are helpful, procedural, and composed—more early robotics than imitation human. Every program is built around a clear editorial promise and a dependable publishing schedule.</p><p>The network currently covers markets with <a href="/shows/501-diamond-hands/">5:01 Diamond Hands</a>, Washington sports with <a href="/shows/district-daily-dose/">District Daily Dose</a>, and women’s history with <a href="/shows/rarely-make-history/">Rarely Make History</a>.</p><h2>Why “needlessly engineered”?</h2><p>Because a broadcast can be punctual, researched, and useful while still showing its machinery. N.E.O.N. builds each show with more care than strictly necessary—and considers that a feature.</p></article></main>
}

function ShowPage({ show }: { show: (typeof SHOWS)[number] }) {
  return <main className="section page"><article className="container article"><span className="chip">{show.schedule}</span><h1>{show.name}</h1><p className="lede">{show.summary}</p>{show.details.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}<h2>Part of N.E.O.N.</h2><p>{show.name} is an openly AI-made production of the <a href="/about/">Needlessly Engineered Online Network</a>.</p><a href="/#shows" className="button button--ghost">Explore all shows</a></article></main>
}

function App() {
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  const show = SHOWS.find(({ slug }) => path === `/shows/${slug}`)
  return <>
    <Navbar />
    {path === '/live' ? <LiveStation /> : path === '/live/agents' ? <LiveAgents /> : path === '/' ? <Home /> : path === '/about' ? <About /> : show ? <ShowPage show={show} /> : <Home />}
    <Footer />
  </>
}

export default App
