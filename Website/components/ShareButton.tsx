"use client";

// The share menu for an episode, a show or NEON Live. What it offers comes from
// GET /api/share (docs/SHARE-CONTRACT.md, section 1), asked for before the menu
// opens so the phone's own share sheet can open straight from the tap.
import { useEffect, useRef, useState } from "react";
import { clock, useEpisode } from "@/lib/player-store";
import type { ShareKind, ShareMenu } from "@/lib/share-links";

function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="secondary"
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
      {copied ? done : label}
    </button>
  );
}

export default function ShareButton({ kind, id, title }: { kind: ShareKind; id: string; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [menu, setMenu] = useState<ShareMenu | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shape, setShape] = useState(0);
  const [atMoment, setAtMoment] = useState(false);
  const [canShare, setCanShare] = useState(false);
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
    setCanShare(typeof navigator.share === "function");
    void load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, id]);

  const picked = menu?.embed?.shapes[shape] ?? null;
  const phone = canShare && typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const appOnly = (app: string) => !phone && (app === "overcast" || app === "pocketcasts" || app === "sms");

  return (
    <>
      <button type="button" className="share-button" aria-haspopup="dialog" aria-label={`Share ${title}`} onClick={() => { if (!menu) void load(0); dialog.current?.showModal(); }}>
        Share
      </button>
      <dialog ref={dialog} className="share-menu" aria-label={`Share ${title}`} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
        <div className="share-menu-body">
          <div className="share-menu-head">
            <h2>Share</h2>
            <button type="button" className="secondary" onClick={() => dialog.current?.close()}>Close</button>
          </div>
          {!menu ? <p role="status">{error ?? "One moment…"}</p> : (
            <>
              <p><strong>{menu.title}</strong>{menu.show ? <><br />{menu.show.title}</> : null}</p>
              <div className="share-menu-row">
                {canShare ? <button type="button" onClick={() => { navigator.share(menu.native).catch(() => {}); }}>Share…</button> : null}
                <CopyButton text={menu.link} label="Copy link" done="Link copied" />
              </div>
              {menu.can_start_at && (second > 0 || atMoment) ? (
                <label className="share-menu-moment">
                  <input type="checkbox" checked={atMoment} onChange={(e) => { setAtMoment(e.target.checked); void load(e.target.checked ? second : 0); }} />
                  Start at {clock(atMoment ? menu.moment || second : second)}
                </label>
              ) : null}
              <ul className="share-menu-apps">
                {menu.apps.filter((app) => !appOnly(app.id)).map((app) => (
                  <li key={app.id}><a href={app.href} {...(app.href.startsWith("https:") ? { target: "_blank", rel: "noopener" } : {})}>{app.label}</a></li>
                ))}
              </ul>
              {menu.subscribe ? (
                <details>
                  <summary>Subscribe</summary>
                  <ul className="share-menu-apps">
                    {menu.subscribe.apps.filter((app) => !appOnly(app.id)).map((app) => <li key={app.id}><a href={app.href} {...(app.href.startsWith("https:") ? { target: "_blank", rel: "noopener" } : {})}>{app.label}</a></li>)}
                  </ul>
                  <CopyButton text={menu.subscribe.feed_url} label="Copy feed address" done="Feed address copied" />
                </details>
              ) : null}
              {menu.embed && picked ? (
                <details>
                  <summary>Put a player on your page</summary>
                  <div className="share-menu-row" role="group" aria-label="Shape">
                    {menu.embed.shapes.map((s, i) => <button key={s.id} type="button" className={i === shape ? undefined : "secondary"} aria-pressed={i === shape} onClick={() => setShape(i)}>{s.label}</button>)}
                  </div>
                  <iframe src={menu.embed.preview_url} title="Preview of the player" loading="lazy" style={{ width: picked.width === "100%" ? "100%" : `${picked.width}px`, height: picked.height, maxWidth: "100%", border: 0 }} />
                  <textarea readOnly rows={3} value={picked.html} aria-label="Code for the player" onFocus={(e) => e.target.select()} />
                  <CopyButton text={picked.html} label="Copy code" done="Code copied" />
                </details>
              ) : null}
              {menu.widget ? (
                <details>
                  <summary>Player for a whole website</summary>
                  <p>A small player in the corner of every page. It always has the show&apos;s newest episode.</p>
                  <textarea readOnly rows={3} value={menu.widget.html} aria-label="Code for the whole website" onFocus={(e) => e.target.select()} />
                  <CopyButton text={menu.widget.html} label="Copy code" done="Code copied" />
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
    </>
  );
}
