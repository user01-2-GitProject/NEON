import type { ReactNode } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import "../../../neon-home.css";
import "../voice-donation.css";

// A DRAWING of voice donations for jimmy to look at (his idea, Dec 30). Nothing
// here records, saves or sends anything, and every name is made up. It answers
// "not found" on the live website, so it can only be seen on a preview.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Voice donations, a drawing | NEON", robots: { index: false, follow: false } };

const LIVE = /(^|\.)needlesslyengineeredonlinenetwork\.com(:\d+)?$/i;

function Panel({ wide, children }: { wide?: boolean; children: ReactNode }) {
  return <section className={`panel quick-show vd-panel${wide ? " vd-wide" : ""}`}>{children}</section>;
}
function Steps({ at }: { at: number }) {
  return (
    <ol className="vd-steps">
      {["Agree", "Record", "Listen"].map((s, i) => (
        <li key={s} className={i + 1 === at ? "on" : i + 1 < at ? "done" : undefined}><b>{i + 1}</b> {s}</li>
      ))}
    </ol>
  );
}
function Wave({ bars, seed, filled = 0 }: { bars: number; seed: number; filled?: number }) {
  return (
    <span className="vd-wave" aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => (
        <i key={i} className={i / bars < filled ? "on" : undefined} style={{ height: `${Math.round(18 + 72 * Math.abs(Math.sin(i * 0.7 + seed) * Math.sin(i * 0.23 + seed * 2)))}%` }} />
      ))}
    </span>
  );
}
function Play({ label }: { label: string }) {
  return (
    <button type="button" className="vd-play" aria-label={label}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8z" /></svg>
    </button>
  );
}
function Player({ title, sub, time, seed }: { title: string; sub: string; time: string; seed: number }) {
  return (
    <div className="vd-player">
      <Play label={`Play ${title}`} />
      <div><b>{title}</b><span>{sub}</span><Wave bars={44} seed={seed} /></div>
      <time>{time}</time>
    </div>
  );
}
function Tick({ on, children }: { on?: boolean; children: ReactNode }) {
  return <label className="vd-tick"><input type="checkbox" defaultChecked={on} /><span>{children}</span></label>;
}

const USES = [
  ["The Slow Lane", "A retired trucker rates rest stops", "6 episodes"],
  ["Dry Rot", "An aunt, a nephew and a sinking boat", "2 episodes"],
  ["Casserole Court", "Two neighbors settle kitchen fights", "1 episode"],
];
const VOICES: [string, string, string, number][] = [
  ["Marge from Toledo", "Warm and unhurried", "Kept out of politics and swearing", 1.2],
  ["Big Lou", "Deep, a little gravelly", "Fine with anything the rules allow", 2.6],
  ["Night Shift Nadia", "Low and calm", "Kept out of ads", 3.7],
  ["Uncle Fitz", "Fast and cheerful", "Kept out of religion and politics", 4.9],
];

const PAGES: Record<string, () => ReactNode> = {
  start: () => (
    <Panel>
      <h1>Donate your voice</h1>
      <p className="vd-lead">Somewhere on NEON, a podcast needs a host who sounds just like you.</p>
      <ol className="vd-how">
        <li><b>Read four short lines.</b> Your phone or computer is all you need.</li>
        <li><b>Hear your copy first.</b> We make a computer copy of your voice. You listen, then decide.</li>
        <li><b>Get the credit.</b> The name you choose goes on every show that uses it.</li>
      </ol>
      <p className="vd-box"><b>Change your mind anytime.</b> One button takes your voice back, and no new episode will use it.</p>
      <div className="vd-row"><button type="button" className="vd-main">Start</button><button type="button" className="secondary vd-side">Hear an example</button></div>
      <p className="muted">It&apos;s a gift, so there&apos;s no pay. For adults 18 and over. It&apos;s separate from using your own voice on your own show: doing one never signs you up for the other.</p>
    </Panel>
  ),
  agree: () => (
    <Panel>
      <Steps at={1} />
      <h1>What you&apos;re saying yes to</h1>
      <p className="vd-draft">Draft wording. A lawyer hasn&apos;t checked it yet.</p>
      <div className="vd-two">
        <div>
          <h2>What happens</h2>
          <ul>
            <li>NEON records you and keeps a computer copy of your voice.</li>
            <li>Any member can pick it for a host, on free shows and paid ones.</li>
            <li>The host will say things you never said. Every episode says its voices are made by AI.</li>
            <li>NEON can earn money from those shows. You aren&apos;t paid.</li>
            <li>We keep it until you take it back, or for 2 years after we last hear from you.</li>
          </ul>
        </div>
        <div>
          <h2>What we don&apos;t allow</h2>
          <ul>
            <li>Sexual content, scams, threats or hate.</li>
            <li>Anyone using it to pretend to be you.</li>
          </ul>
          <p>NEON won&apos;t sell your recording.</p>
          <h2>If you take it back</h2>
          <ul>
            <li>No new episode uses it.</li>
            <li>We delete the recording and the copy.</li>
            <li>Episodes already out stay up.</li>
          </ul>
        </div>
      </div>
      <fieldset className="vd-field">
        <h2>Keep my voice out of these, too</h2>
        <div className="vd-ticks4"><Tick>Politics</Tick><Tick>Religion</Tick><Tick>Swearing</Tick><Tick>Ads</Tick></div>
      </fieldset>
      <fieldset className="vd-field vd-sign">
        <Tick>I&apos;m 18 or older, and the voice I&apos;m about to record is my own.</Tick>
        <Tick>I agree to NEON recording and copying my voice, and using it the way this page says.</Tick>
        <div className="vd-two">
          <div><label htmlFor="vd-state">Your state</label><select id="vd-state"><option>Choose one</option></select></div>
          <div><label htmlFor="vd-name">Type your full name to sign</label><input id="vd-name" placeholder="Only NEON sees this" /></div>
        </div>
      </fieldset>
      <div className="vd-row"><button type="button" className="vd-main" disabled>Agree and start recording</button></div>
      <p className="muted"><a href="#">No thanks, take me back</a></p>
    </Panel>
  ),
  record: () => (
    <Panel>
      <Steps at={2} />
      <div className="vd-linehead"><h1>Line 2 of 4</h1><span className="vd-ok">✓ Your room is quiet enough</span></div>
      <p className="muted">Read it out loud, the way you&apos;d tell a friend.</p>
      <blockquote className="vd-read">The ferry was late again, so Walter bought two coffees and gave one to a very polite seagull.</blockquote>
      <div className="vd-live"><Wave bars={56} seed={2.2} filled={0.62} /><p><b>Good and clear.</b> Stay about a hand away from the microphone.</p></div>
      <div className="vd-row"><button type="button" className="danger vd-main vd-stop"><i aria-hidden="true" />Stop</button><button type="button" className="secondary vd-side">Start this line over</button></div>
      <ul className="vd-tips">
        <li>Tripped on a word? Start over as often as you like.</li>
        <li>Take a breath first. Slow is good.</li>
        <li>Your lines are picked fresh, so an old recording won&apos;t work.</li>
      </ul>
    </Panel>
  ),
  listen: () => (
    <Panel>
      <Steps at={3} />
      <h1>Here&apos;s how you sound</h1>
      <Player title="You" sub="The lines you just read" time="0:38" seed={1} />
      <Player title="Your NEON voice" sub="Reading something you never said" time="0:14" seed={3.1} />
      <p className="vd-again">Not happy with it? <a href="#">Record again</a></p>
      <label htmlFor="vd-credit">Name people will see</label>
      <input id="vd-credit" defaultValue="Marge from Toledo" />
      <p className="muted">Use your first name or make one up. Leave out your full name.</p>
      <div className="vd-row"><button type="button" className="vd-main">Donate my voice</button><button type="button" className="secondary vd-side">Never mind, delete it all</button></div>
      <p className="muted">Nobody can use your voice until you press Donate and a person at NEON has listened to it.</p>
    </Panel>
  ),
  mine: () => (
    <Panel>
      <div className="vd-linehead"><h1>Your donated voice</h1><span className="vd-ok">✓ In use</span></div>
      <p className="vd-lead"><b>Marge from Toledo</b> is on 3 shows.</p>
      <ul className="vd-uses">
        {USES.map(([show, about, count]) => (
          <li key={show}><div><b>{show}</b><span>{about}</span><span className="vd-count">{count}</span></div><button type="button" className="secondary">Listen</button><a href="#">Report</a></li>
        ))}
      </ul>
      <p className="muted">Kept out of politics and swearing. <a href="#">Change</a></p>
      <div className="vd-back">
        <h2>Changed your mind?</h2>
        <div className="vd-row"><button type="button" className="danger vd-main">Take my voice back</button><button type="button" className="secondary vd-side">Pause it for now</button></div>
        <p>No new episode will use it, and we delete your recording and the copy. Shows that used it switch to another voice. Episodes already out stay up. If one crosses a line, report it and a person will look.</p>
      </div>
    </Panel>
  ),
  credit: () => (
    <Panel>
      <p className="vd-kicker">Episode 6</p>
      <h1>The Slow Lane</h1>
      <p className="vd-lead">Forty rest stops, one clean bathroom. Hosted by Dottie.</p>
      <Player title="Play episode 6" sub="The Slow Lane" time="14:20" seed={2.4} />
      <div className="vd-credit">
        <h2>Whose voice is this?</h2>
        <p>Dottie is a made-up host. Her voice was donated by <b>Marge from Toledo</b> and is read by AI. Marge didn&apos;t write or say these words.</p>
        <div className="vd-row"><button type="button" className="secondary">Report this voice</button><button type="button" className="secondary">Donate yours</button></div>
      </div>
    </Panel>
  ),
  library: () => (
    <Panel wide>
      <div className="vd-linehead"><h1>Donated voices</h1><a href="#" className="btn secondary">Donate yours</a></div>
      <p className="vd-lead">Given by NEON members. Pick one for your host.</p>
      <ul className="vd-cards">
        {VOICES.map(([name, sound, limits, seed]) => (
          <li key={name}>
            <div className="vd-cardtop"><Play label={`Hear ${name}`} /><div><b>{name}</b><span>{sound}</span></div></div>
            <Wave bars={40} seed={seed} />
            <p>{limits}</p>
            <div className="vd-row"><button type="button">Use this voice</button><a href="#">Report</a></div>
          </li>
        ))}
      </ul>
      <p className="muted">Your host is a made-up person. Don&apos;t say or hint that the donor is really speaking. We check every script before a donated voice reads it.</p>
    </Panel>
  ),
  review: () => (
    <Panel wide>
      <div className="vd-linehead"><h1>Voices to check</h1><span className="vd-ok">2 waiting</span></div>
      <p className="vd-lead">Only you see this page. Nobody can use a voice until you say yes.</p>
      <div className="vd-review">
        <div>
          <h2>Marge from Toledo</h2>
          <Player title="The recording" sub="All four lines, read live on our page" time="0:38" seed={1} />
          <Player title="The copy" sub="A sample line" time="0:14" seed={3.1} />
          <ul className="vd-checks"><li>✓ Read the fresh lines word for word</li><li>✓ Said they&apos;re 18 or older, and signed</li><li>✓ Clear enough to copy</li></ul>
        </div>
        <div className="vd-ask">
          <h2>Listen for</h2>
          <ul><li>Someone who sounds like a child</li><li>A famous voice, or an impression of one</li><li>A robot voice, or a recording played into the microphone</li><li>More than one person</li></ul>
          <div className="vd-row"><button type="button" className="vd-main">Let it in</button><button type="button" className="danger vd-side">Turn it down</button></div>
          <p className="muted">Turning it down deletes the recording and tells the donor why.</p>
        </div>
      </div>
    </Panel>
  ),
};

export default async function VoiceDonationDrawing({ params }: { params: Promise<{ step: string }> }) {
  const { step } = await params;
  const host = (await headers()).get("host") ?? "";
  const draw = Object.hasOwn(PAGES, step) ? PAGES[step] : null;
  if (!draw || LIVE.test(host)) notFound();
  return <main className="container vd">{draw()}</main>;
}
