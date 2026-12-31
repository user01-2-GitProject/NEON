"use client";

// The share menu for an episode, a show or NEON Live. What it offers comes from
// GET /api/share (docs/SHARE-CONTRACT.md, section 1), asked for when the menu is
// opened, so a page full of show cards asks for nothing.
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BRAND_ICONS } from "@/lib/brand-icons";
import { clock, useEpisode } from "@/lib/player-store";
import type { ShareKind, ShareLink, ShareMenu } from "@/lib/share-links";

export function CopyButton({ text, label, done, className = "secondary" }: { text: string; label: string; done: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt("Copy this", text);
        }
      }}
    >
      <span aria-live="polite">{copied ? done : label}</span>
    </button>
  );
}

const LINES: Record<string, string> = { sms: "M3 4h18v13H10l-5 4v-4H3z", email: "M2 5h20v14H2zM2 6l10 8L22 6", more: "M12 16V3M7 8l5-5 5 5M5 12v9h14v-9" };

function AppIcon({ id }: { id: string }) {
  if (id in BRAND_ICONS) return <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="currentColor" d={BRAND_ICONS[id as keyof typeof BRAND_ICONS].path} /></svg>;
  if (id in LINES) return <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" d={LINES[id]} /></svg>;
  // LinkedIn asks for its own mark only, so it gets its two letters in plain type.
  return <b className="share-menu-letters" aria-hidden="true">in</b>;
}

const away = (href: string) => (href.startsWith("https:") ? { target: "_blank", rel: "noopener" } : {});
const Tiles = ({ apps, children }: { apps: ShareLink[]; children?: ReactNode }) => (
  <ul className="share-menu-tiles">
    {apps.map((app) => <li key={app.id}><a href={app.href} {...away(app.href)}><AppIcon id={app.id} />{app.label}</a></li>)}
    {children}
  </ul>
);

export default function ShareButton({ kind, id, title, label = "Share", className = "share-button", clip = null }: {
  kind: ShareKind;
  id: string;
  title: string;
  label?: string;
  className?: string;
  /** Where to make a video clip of it, for the person who may. */
  clip?: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" aria-label={label === "Share" ? `Share ${title}` : undefined} onClick={() => setOpen(true)}>{label}</button>
      {open ? <ShareDialog kind={kind} id={id} title={title} clip={clip} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ShareDialog({ kind, id, title, clip, onClose }: { kind: ShareKind; id: string; title: string; clip: string | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [menu, setMenu] = useState<ShareMenu | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shape, setShape] = useState(0);
  const [atMoment, setAtMoment] = useState(false);
  // Where the listener is now, for "Start at 1:23".
  const { time } = useEpisode(kind === "episode" ? id : "");
  const second = Math.floor(time);

  async function load(at: number) {
    try {
      const res = await fetch(`/api/share?kind=${kind}&id=${encodeURIComponent(id)}${at ? `&t=${at}` : ""}`);
      const data = (await res.json().catch(() => null)) as (ShareMenu & { error?: string }) | null;
      if (!res.ok || !data) throw new Error(data?.error);
      setError(null);
      setMenu(data);
    } catch (e) {
      setMenu(null);
      setError((e instanceof Error && e.message) || "That can't be shared right now.");
    }
  }
  useEffect(() => {
    dialog.current?.showModal();
    void load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const picked = menu?.embed?.shapes[shape] ?? null;
  const phone = window.matchMedia("(pointer: coarse)").matches;
  const canShare = typeof navigator.share === "function";
  const here = (app: ShareLink) => phone || !["overcast", "pocketcasts", "sms", "messenger"].includes(app.id);
  const apps = menu?.apps.filter(here) ?? [];

  return (
    <dialog ref={dialog} className="share-menu" aria-label={`Share ${title}`} onClose={onClose} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
      <div className="share-menu-body">
        <div className="share-menu-head">
          <h2>Share</h2>
          <button type="button" className="share-menu-close" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <p className="share-menu-title">{title}</p>
        {clip ? <Link href={clip} className="btn share-menu-big" onClick={() => dialog.current?.close()}>Make a video clip</Link> : null}
        {!menu ? <p role="status">{error ?? "One moment…"}</p> : (
          <>
            <CopyButton text={menu.link} label="Copy link" done="Link copied" className={`share-menu-big${clip ? " secondary" : ""}`} />
            {menu.download ? <a href={menu.download} download className="btn secondary share-menu-big">Download episode</a> : null}
            {menu.can_start_at && (second > 0 || atMoment) ? (
              <label className="share-menu-moment">
                <input type="checkbox" checked={atMoment} onChange={(e) => { setAtMoment(e.target.checked); void load(e.target.checked ? second : 0); }} />
                Start at {clock(atMoment ? menu.moment || second : second)}
              </label>
            ) : null}
            <Tiles apps={apps.slice(0, 6)} />
            <details>
              <summary>More places</summary>
              <Tiles apps={apps.slice(6)}>
                {canShare ? <li><button type="button" onClick={() => { navigator.share(menu.native).catch(() => {}); }}><AppIcon id="more" />{phone ? "My other apps" : "Other apps"}</button></li> : null}
              </Tiles>
            </details>
            {menu.subscribe ? (
              <details>
                <summary>Follow in a podcast app</summary>
                <ul className="share-menu-apps">
                  {menu.subscribe.apps.filter(here).map((app) => <li key={app.id}><a href={app.href} {...away(app.href)}>{app.label}</a></li>)}
                </ul>
                <CopyButton text={menu.subscribe.feed_url} label="Copy feed address" done="Feed address copied" />
              </details>
            ) : null}
            {menu.embed && picked ? (
              <details>
                <summary>Player for your website</summary>
                <div className="share-menu-row" role="group" aria-label="Shape">
                  {menu.embed.shapes.map((s, i) => <button key={s.id} type="button" className={i === shape ? undefined : "secondary"} aria-pressed={i === shape} onClick={() => setShape(i)}>{s.label}</button>)}
                </div>
                <iframe src={menu.embed.preview_url} title="Preview of the player" loading="lazy" style={{ width: picked.width === "100%" ? "100%" : `${picked.width}px`, height: picked.height, maxWidth: "100%", border: 0 }} />
                <textarea readOnly rows={3} value={picked.html} aria-label="Code for the player" onFocus={(e) => e.target.select()} />
                <CopyButton text={picked.html} label="Copy code" done="Code copied" />
                {menu.widget ? (
                  <>
                    <p><strong>Or one for every page of it</strong><br />A small player in the corner. It always has the show&apos;s newest episode.</p>
                    <textarea readOnly rows={3} value={menu.widget.html} aria-label="Code for the whole website" onFocus={(e) => e.target.select()} />
                    <CopyButton text={menu.widget.html} label="Copy code" done="Code copied" />
                  </>
                ) : null}
              </details>
            ) : null}
            <details>
              <summary>QR code</summary>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={menu.qr.svg} alt={`QR code for ${menu.title}`} width={180} height={180} loading="lazy" />
              <p><a href={menu.qr.png} download>Download</a></p>
            </details>
          </>
        )}
      </div>
    </dialog>
  );
}
