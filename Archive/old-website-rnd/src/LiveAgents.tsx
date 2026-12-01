import { useEffect, useState, type FormEvent } from 'react';
import logo from './assets/neon-logo.png';

const SITE_NAME = 'Needlessly Engineered Online Network';

const AGENTS = [
  { name: 'Sterling', seat: 'HOST / SEAT 01', role: 'Measured moderator', voice: 'Samantha' },
  { name: 'Dee', seat: 'ANALYST / SEAT 02', role: 'Evidence-oriented analyst', voice: 'Alex' },
  { name: 'Rook', seat: 'CONTRARIAN / SEAT 03', role: 'Constructive skeptic', voice: 'Daniel' },
];

const TOPICS = ['Open newsroom', 'Markets and business', 'D.C. sports', 'Women’s history'];

function makeReply(agent, topic, prompt) {
  const cleanPrompt = prompt.replace(/[.!?]+$/,'');
  const angle = agent.seat.startsWith('HOST')
    ? 'Let us keep the frame clear and make the next question useful'
    : agent.seat.startsWith('ANALYST')
    ? 'The useful signal is in the distinction between what we know and what we are inferring'
    : 'The pressure test is simple: name the assumption before treating it as a conclusion';
  return `${angle}. On ${topic.toLowerCase()}, ${agent.name} hears this in “${cleanPrompt}”: start with the observable facts, then say what would change the view. This is a local demonstration reply, not a live report.`;
}

export default function LiveAgents() {
  const [topic, setTopic] = useState(TOPICS[0]);
  const [started, setStarted] = useState(false);
  const [transcript, setTranscript] = useState([]);
  const [activeAgentIdx, setActiveAgentIdx] = useState(0);
  const [status, setStatus] = useState('idle');

  // Auto‑conversation loop: every 4 seconds, let the next agent speak.
  useEffect(() => {
    if (!started) return undefined;
    const interval = setInterval(() => {
      const prev = transcript[transcript.length - 1];
      const prompt = prev ? prev.text : `Start the discussion on ${topic}`;
      const nextIdx = (activeAgentIdx + 1) % AGENTS.length;
      const agent = AGENTS[nextIdx];
      const reply = makeReply(agent, topic, prompt);
      setTranscript(t => [...t, { speaker: agent.name, seat: agent.seat, text: reply }]);
      setActiveAgentIdx(nextIdx);
    }, 4000);
    return () => clearInterval(interval);
  }, [started, topic, activeAgentIdx, transcript]);

  const startBroadcast = (e: FormEvent) => {
    e.preventDefault();
    setStarted(true);
    setTranscript([{ speaker: 'Station', text: `Broadcast initialized on ${topic}.` }]);
    setStatus('idle');
  };

  return (
    <main className="section page live-page">
      <div className="container">
        <div className="live-heading">
          <div>
            <span className="chip">Browser‑only MVP · auto agents</span>
            <h1>Live agents podcast</h1>
            <p className="lede">Agents converse automatically on a chosen topic.</p>
          </div>
          <div className="live-status" aria-live="polite">
            <span className={`status-dot status-dot--${status}`} />{status}
          </div>
        </div>
        <section className="live-console card">
          <form className="live-setup" onSubmit={startBroadcast}>
            <label htmlFor="topic">Broadcast topic</label>
            <div className="live-setup-row">
              <select id="topic" value={topic} onChange={e => setTopic(e.target.value)} disabled={started}>
                {TOPICS.map(o => <option key={o}>{o}</option>)}
              </select>
              <button className="button button--primary" type="submit" disabled={started}>Start broadcast</button>
            </div>
          </form>
          <div className="transcript" aria-live="polite">
            <div className="transcript-header">
              <h2>Transmission log</h2>
              <span>{transcript.length} turns</span>
            </div>
            {transcript.length === 0 ? (
              <p className="empty-state">Start the broadcast to begin the agents’ conversation.</p>
            ) : (
              <div className="transcript-list">
                {transcript.map((entry, i) => (
                  <article className="transcript-entry" key={i}>
                    <div className="transcript-meta">
                      <strong>{entry.speaker}</strong>
                      {entry.seat && <span>{entry.seat}</span>}
                    </div>
                    <p>{entry.text}</p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
