"use client";

// "Make a video clip": the maker picks a part of an episode and gets a tall
// video with the cover, the words and NEON's name, to post wherever they like.
// It's all made in their own browser (lib/clip*.ts). NEON posts nothing.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CopyButton } from "@/components/ShareButton";
import { BRAND_ICONS } from "@/lib/brand-icons";
import { bestParts, captionsFor, CLIP_LONGEST, fitWords, partSeconds, PER_SECOND, quoteOf, tapLine, wordsToPost, type ClipPart, type Timing } from "@/lib/clip";
import { listen, type EpisodeSound } from "@/lib/clip-sound";
import { CantMakeVideo, CLIP_HEIGHT, CLIP_WIDTH, clipFonts, clipImage, END_SECONDS, makeClip, painter, type ClipPicture } from "@/lib/clip-video";
import { clock, pauseEpisode } from "@/lib/player-store";

export type ClipEpisode = {
  id: string;
  title: string;
  show: string;
  script: string;
  src: string;
  seconds: number | null;
  /** The cover, then a plainer copy in case the first can't be drawn. */
  art: string[];
  link: string;
  site: string;
};
type Heard = { sound: EpisodeSound; timing: Timing; found: ClipPart[] };
type Made = { url: string; file: File };

const APPS = ["tiktok", "instagram", "youtube", "facebook"] as const;
const BARS = 110;

/** `onNeon`: an owner, who can put the clip in the row on the home page. */
export default function ClipMaker({ episode, onNeon = false }: { episode: ClipEpisode; onNeon?: boolean }) {
  const [heard, setHeard] = useState<Heard | null>(null);
  const [listening, setListening] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [part, setPart] = useState<ClipPart | null>(null);
  /** Their own part, picked from the lines or with the gold handles. */
  const [own, setOwn] = useState<false | "lines" | "handles">(false);
  const [starting, setStarting] = useState(true);
  const [making, setMaking] = useState<number | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [posted, setPosted] = useState<"no" | "sending" | "yes">("no");
  const [pictures, setPictures] = useState<{ cover: HTMLImageElement | null; logo: HTMLImageElement | null } | null>(null);
  const [canSend, setCanSend] = useState(false);
  const stop = useRef(new AbortController());
  const top = useRef<HTMLHeadingElement>(null);

  const hear = useCallback(async () => {
    setProblem(null);
    setListening(0);
    try {
      const sound = await listen(episode.src, episode.seconds, setListening);
      const timing = fitWords(episode.script, sound.loudness);
      const found = bestParts(timing.lines);
      if (!found.length) return setProblem("This episode's words aren't saved on NEON, so it can't make a clip of it.");
      setHeard({ sound, timing, found: [...found].sort((a, b) => a.from - b.from) });
      setPart(found[0]);
    } catch {
      setProblem("The episode's sound didn't load. Check your connection and try again.");
    }
  }, [episode]);

  useEffect(() => {
    void hear();
    void (async () => {
      const [cover, logo] = await Promise.all([clipImage(episode.art[0]).then((image) => image ?? (episode.art[1] ? clipImage(episode.art[1]) : null)), clipImage("/icon-192.png"), clipFonts()]);
      setPictures({ cover, logo });
    })();
    const working = (stop.current = new AbortController());
    return () => working.abort();
  }, [hear, episode.art]);
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);

  // A breath either side, so the first and last words aren't clipped.
  const cut = useMemo(() => {
    if (!heard || !part) return null;
    const { lines } = heard.timing;
    const before = part.from ? lines[part.from - 1].end : 0;
    const after = lines[part.to + 1]?.start ?? heard.sound.loudness.seconds;
    return { from: Math.max((before + lines[part.from].start) / 2, lines[part.from].start - 0.15), to: Math.min((after + lines[part.to].end) / 2, lines[part.to].end + 0.35) };
  }, [heard, part]);
  const picture = useMemo<ClipPicture | null>(() => {
    if (!heard || !part || !cut || !pictures) return null;
    return {
      show: episode.show, site: episode.site, ...pictures,
      captions: captionsFor(heard.timing.words, part, cut.from),
      loudness: heard.sound.loudness.values.subarray(Math.round(cut.from * PER_SECOND), Math.round(cut.to * PER_SECOND)),
      seconds: cut.to - cut.from,
    };
  }, [heard, part, cut, pictures, episode]);

  const choose = (next: ClipPart) => { setPart(next); setMade(null); setProblem(null); };

  async function make() {
    if (!heard || !cut || !picture || making !== null) return;
    pauseEpisode();
    setProblem(null);
    setMaking(0);
    top.current?.scrollIntoView({ block: "start" });
    try {
      const blob = await makeClip(picture, await heard.sound.slice(cut.from, cut.to), setMaking, stop.current.signal);
      const name = `${episode.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 60) || "neon"}-clip.mp4`;
      const file = new File([blob], name, { type: "video/mp4" });
      setCanSend(window.matchMedia("(pointer: coarse)").matches && Boolean(navigator.canShare?.({ files: [file] })));
      setPosted("no");
      setMade({ url: URL.createObjectURL(blob), file });
      top.current?.focus();
    } catch (err) {
      if (stop.current.signal.aborted) return;
      setProblem(err instanceof CantMakeVideo ? "This browser can't make videos yet. Open this page in the newest Chrome, Safari or Edge." : "The video didn't come out. Press Make the clip to try again.");
      if (!(err instanceof CantMakeVideo)) console.error(err);
    } finally {
      setMaking(null);
    }
  }

  async function putOnNeon(file: File) {
    setProblem(null);
    setPosted("sending");
    try {
      const res = await fetch(`/api/clips?episode=${episode.id}`, { method: "POST", headers: { "Content-Type": "video/mp4" }, body: file });
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "");
      const { id } = (await res.json()) as { id: string };
      // Without its still the clip shows a moment of the video instead, so this may fail.
      const still = picture && (await stillOf(picture));
      if (still) await fetch(`/api/clips/${id}`, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: still }).catch(() => {});
      setPosted("yes");
    } catch (err) {
      setPosted("no");
      setProblem((err instanceof TypeError ? "" : (err as Error).message) || "The clip didn't get to NEON. Try again in a minute.");
    }
  }

  const lines = heard?.timing.lines ?? [];
  const words = part && cut ? wordsToPost(quoteOf(lines, part), episode.title, episode.show, `${episode.link}?t=${Math.floor(cut.from)}`) : "";
  const step = made ? "ready" : making !== null ? "making" : "pick";
  const heading = step === "ready" ? "Your clip is ready" : step === "making" ? "Making your clip" : "Pick the best part";

  return (
    <div className="clip-maker" data-step={step}>
      <div className="clip-main">
        <p className="clip-from"><Link href={`/episodes/${episode.id}`}><span className="show-title-text">{episode.show}</span> <span className="episode-title-text">{episode.title}</span></Link></p>
        <h1 ref={top} tabIndex={-1}>{heading}</h1>
        {problem ? (
          <div role="alert" className="clip-problem"><p>{problem}</p>{!heard ? <button type="button" onClick={() => void hear()}>Try again</button> : null}</div>
        ) : null}

        {!heard ? (
          problem ? null : <Progress label="NEON is listening to the episode…" done={listening} />
        ) : step === "making" ? (
          <Progress label="This can take up to a minute. Keep this page open." done={making ?? 0} />
        ) : step === "ready" && made ? (
          <div className="clip-ready">
            <video className="clip-video" src={made.url} controls playsInline aria-label="Your clip" />
            {canSend ? <button type="button" onClick={() => { navigator.share({ files: [made.file], text: words }).catch(() => {}); }}>Send to an app</button> : null}
            <p className="clip-apps">
              <span className="sr-only">It fits TikTok, Instagram, YouTube and Facebook.</span>
              {APPS.map((app) => <svg key={app} viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="currentColor" d={BRAND_ICONS[app].path} /></svg>)}
            </p>
            <a className={canSend ? "btn secondary" : "btn"} href={made.url} download={made.file.name}>{canSend ? "Save to my phone" : "Download the video"}</a>
            {onNeon ? (posted === "yes" ? <p role="status">It&apos;s on NEON. <Link href="/#discover">See it on the home page</Link></p> : (
              <button type="button" disabled={posted === "sending"} onClick={() => void putOnNeon(made.file)}>{posted === "sending" ? "Putting it on NEON…" : "Put it on NEON"}</button>
            )) : null}
            <CopyButton text={words} label="Copy the words to post" done="Words copied" />
            <p className="clip-note">When you post, switch on the app&apos;s AI label. These apps ask for it.</p>
            <button type="button" className="secondary" onClick={() => setMade(null)}>Pick a different part</button>
          </div>
        ) : (
          <>
            <p className="clip-note">{heard.found.length > 1 ? `NEON found ${heard.found.length === 2 ? "two" : "three"} good parts. Tap one, or choose your own.` : "Tap this part, or choose your own."}</p>
            <div className="clip-cards">
              {heard.found.map((p) => {
                const on = !own && part?.from === p.from && part.to === p.to;
                return (
                  <button key={p.from} type="button" className="clip-card" aria-pressed={on} onClick={() => { setOwn(false); choose(p); }}>
                    <small>{clock(lines[p.from].start)} · {Math.round(partSeconds(lines, p))} seconds</small>
                    “{quoteOf(lines, p)}”
                  </button>
                );
              })}
            </div>
            {own !== "lines" ? <button type="button" className="secondary" onClick={() => { setOwn("lines"); setStarting(true); }}>Choose my own part</button> : (
              <div className="clip-own">
                <p role="status"><strong>{starting ? "Tap the line where your clip starts." : "Now tap the line where it ends."}</strong></p>
                <Lines timing={heard.timing} part={part} onTap={(line) => { choose(tapLine(lines, part, line, starting)); setStarting(!starting); }} />
              </div>
            )}
            {part ? <Wave heard={heard} part={part} title={episode.title} onSlide={(next) => { if (!own) setOwn("handles"); choose(next); }} /> : null}
            <button type="button" className="clip-make" disabled={!picture} onClick={() => void make()}>Make the clip</button>
          </>
        )}
      </div>
      {picture && cut && heard && !made ? <Preview picture={picture} busy={making !== null} sound={() => heard.sound.slice(cut.from, cut.to)} /> : null}
    </div>
  );
}

/** One moment of the clip, as the picture people see before they press play. */
async function stillOf(picture: ClipPicture): Promise<Blob | null> {
  const canvas = Object.assign(document.createElement("canvas"), { width: CLIP_WIDTH, height: CLIP_HEIGHT });
  const c = canvas.getContext("2d");
  if (!c) return null;
  painter(picture)(c, Math.min(1.5, picture.seconds / 2));
  return new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.82));
}

function Progress({ label, done }: { label: string; done: number }) {
  return (
    <div className="clip-progress">
      <p>{label}</p>
      <progress max={1} value={done} aria-label={label} />
      <p aria-hidden="true">{Math.round(done * 100)}%</p>
    </div>
  );
}

function Lines({ timing, part, onTap }: { timing: Timing; part: ClipPart | null; onTap: (line: number) => void }) {
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const on = box.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (on && box.current) box.current.scrollTop = on.offsetTop - box.current.offsetTop - 40;
    // Only where it opens; after that the list stays where the person put it.
  }, []);
  return (
    <ol className="clip-lines" ref={box}>
      {timing.lines.map((line, i) => (
        <li key={i}>
          <button type="button" aria-pressed={Boolean(part && i >= part.from && i <= part.to)} onClick={() => onTap(i)}><small>{clock(line.start)}</small>{line.text}</button>
        </li>
      ))}
    </ol>
  );
}

/** The episode's sound as bars, with two gold handles. They land on whole sentences. For wide screens. */
function Wave({ heard, part, title, onSlide }: { heard: Heard; part: ClipPart; title: string; onSlide: (part: ClipPart) => void }) {
  const { lines } = heard.timing;
  const { values, seconds } = heard.sound.loudness;
  const bars = useMemo(() => {
    const each = values.length / BARS;
    const loud = Array.from({ length: BARS }, (_, i) => { let sum = 0; for (let n = Math.floor(i * each); n < (i + 1) * each; n++) sum += values[n] ?? 0; return sum / each; });
    const peak = Math.max(...loud) || 1;
    return loud.map((v) => 14 + (v / peak) * 86);
  }, [values]);
  const start = lines[part.from].start;
  const end = lines[part.to].end;
  const nearest = (at: number, edge: "start" | "end") => lines.reduce((best, line, i) => (Math.abs(line[edge] - at) < Math.abs(lines[best][edge] - at) ? i : best), 0);
  function slide(edge: "start" | "end", at: number) {
    let { from, to } = part;
    if (edge === "start") { from = nearest(at, "start"); to = Math.max(from, to); while (to > from && partSeconds(lines, { from, to }) > CLIP_LONGEST) to--; }
    else { to = nearest(at, "end"); from = Math.min(from, to); while (from < to && partSeconds(lines, { from, to }) > CLIP_LONGEST) from++; }
    if (from !== part.from || to !== part.to) onSlide({ from, to });
  }
  return (
    <div className="clip-wave">
      <p><strong>{title}</strong><span>{Math.round(end - start)} seconds</span></p>
      <div className="clip-wave-bars">
        {bars.map((high, i) => { const at = ((i + 0.5) / BARS) * seconds; return <i key={i} data-on={at >= start - seconds / BARS / 2 && at <= end + seconds / BARS / 2} style={{ height: `${high}%` }} />; })}
        <input type="range" aria-label="Where the clip starts" min={0} max={seconds} step={0.5} value={start} aria-valuetext={clock(start)} onChange={(e) => slide("start", Number(e.currentTarget.value))} />
        <input type="range" aria-label="Where the clip ends" min={0} max={seconds} step={0.5} value={end} aria-valuetext={clock(end)} onChange={(e) => slide("end", Number(e.currentTarget.value))} />
      </div>
    </div>
  );
}

/** What the video will look like, and sound like when played. For wide screens. */
function Preview({ picture, busy, sound }: { picture: ClipPicture; busy: boolean; sound: () => Promise<AudioBuffer> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(false);
  const quiet = useRef<(() => void) | null>(null);

  useEffect(() => {
    // Hidden on a phone, where drawing it would only cost battery.
    const c = canvas.current?.offsetParent ? canvas.current.getContext("2d") : null;
    if (c) painter(picture)(c, Math.min(1.5, picture.seconds / 2));
    return () => quiet.current?.();
  }, [picture]);
  useEffect(() => { if (busy) quiet.current?.(); }, [busy]);

  async function play() {
    if (playing) return quiet.current?.();
    pauseEpisode();
    const context = new AudioContext();
    let frame = 0;
    let over = false;
    setPlaying(true);
    quiet.current = () => { over = true; cancelAnimationFrame(frame); void context.close().catch(() => {}); quiet.current = null; setPlaying(false); };
    const finish = quiet.current;
    try {
      const node = new AudioBufferSourceNode(context, { buffer: await sound() });
      if (over) return;
      node.connect(context.destination);
      const paint = painter(picture);
      const began = context.currentTime + 0.05;
      node.start(began);
      const draw = () => {
        const at = Math.max(0, context.currentTime - began);
        const c = canvas.current?.getContext("2d");
        if (over || !c || at > picture.seconds + END_SECONDS) return finish();
        paint(c, at);
        frame = requestAnimationFrame(draw);
      };
      draw();
    } catch { finish(); }
  }

  return (
    <aside className="clip-preview" aria-label="Preview">
      <canvas ref={canvas} width={CLIP_WIDTH} height={CLIP_HEIGHT} role="img" aria-label="How your clip will look" />
      <button type="button" className="secondary" disabled={busy} onClick={() => void play()}>{playing ? "❚❚ Stop" : "▶ Play this part"}</button>
    </aside>
  );
}
