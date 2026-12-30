// The players other websites show in a frame: one episode, a show with its
// episodes, and the NEON Live station. Each is one small standalone page with
// no cookies, no sign-in and none of the website's scripts.
//
// lib/sharing.ts decides what may be shown. This file only draws it.
import { createHash } from "node:crypto";
import { EMBED_CSS, EMBED_SIZES } from "@/lib/embed-style";
import { EMBED_SCRIPT } from "@/lib/embed-script";

export type EmbedEpisode = {
  id: string;
  title: string;
  /** The audio address, tagged so the play counter knows it came from a player. */
  src: string;
  art: string;
  href: string;
  note: string;
  seconds: number | null;
};

export type EmbedOptions = {
  /** Seconds into the first episode. */
  start?: number;
  /** Which episode of a show to begin on. */
  episode?: string | null;
  /** Set by the site widget: a bar along the bottom, or a card in a corner. */
  widget?: "bar" | "corner" | null;
  resume?: boolean;
  /** Speed to carry on at. */
  rate?: number;
  /** A show can leave its list of episodes out. */
  list?: boolean;
};

export const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** JSON that can sit inside a <script> tag: nothing in a title can close it. */
const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ");

const sha = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

let policy: string | null = null;
/** Any site may frame a player. The page itself may run only this file's own script and style. */
export function embedPolicy(): string {
  policy ??= [
    "default-src 'none'",
    `script-src ${sha(EMBED_SCRIPT)}`,
    `style-src ${sha(EMBED_CSS)}`,
    "img-src 'self' https:",
    "media-src 'self' https:",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors *",
  ].join("; ");
  return policy;
}

export function embedHeaders(maxAge = 60): Record<string, string> {
  return {
    "Content-Type": "text/html; charset=utf-8",
    // Short, so a take-down or a switched-off show reaches every player quickly.
    "Cache-Control": `public, max-age=${maxAge}`,
    "Content-Security-Policy": embedPolicy(),
    // The website's own pages belong in Google, not these copies of them.
    "X-Robots-Tag": "noindex",
    // WordPress frames have no origin of their own, so a player's own reads need this.
    "Access-Control-Allow-Origin": "*",
  };
}

const external = 'target="_blank" rel="noopener"';

function page(title: string, canonical: string, body: string, data?: unknown): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="canonical" href="${escapeHtml(canonical)}">
<style>${EMBED_CSS}</style>
</head>
${body}
${data ? `<script type="application/json" id="data">${safeJson(data)}</script>\n<script>${EMBED_SCRIPT}</script>\n` : ""}</html>`;
}

const icon = (path: string, size: number) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg>`;
const line = (path: string, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" d="${path}"/></svg>`;
const mark = (origin: string) => `<a class="mark" href="${origin}/" ${external} aria-label="NEON"><img src="/embed-files/mark.webp" alt="" width="24" height="24"><span>NEON</span></a>`;
const playButton = (disabled = false) => `<button type="button" class="play" id="play" aria-label="Play"${disabled ? " disabled" : ""}>${icon("M8 5v14l11-7z", 24)}</button>`;

// The floating player's own buttons. #grip marks the part people drag: the
// website it sits on puts the real handle over it (public/widget.js).
function tools(widget: EmbedOptions["widget"]): string {
  if (!widget) return "";
  return `<div class="tools">${widget === "corner" ? `<button type="button" id="size" aria-label="Open the player">${line("M6 15l6-6 6 6", "more")}</button>` : ""}<button type="button" id="close" aria-label="Close the player">${line("M6 6l12 12M18 6L6 18")}</button></div>${widget === "corner" ? '<div class="grip" id="grip" aria-hidden="true"></div>' : ""}`;
}

/** How tall the website makes the floating player in each state. */
const sizes = (withNext: boolean) => ({
  bar: [EMBED_SIZES.bar, EMBED_SIZES.barExpanded],
  corner: [EMBED_SIZES.compact, withNext ? EMBED_SIZES.openWithNext : EMBED_SIZES.open, withNext ? EMBED_SIZES.queue : EMBED_SIZES.open],
});

export type EmbedPlayer = {
  kind: "episode" | "show";
  origin: string;
  /** This player's own address, asked again when the audio won't load. */
  self: string;
  show: { title: string; href: string };
  episodes: EmbedEpisode[];
  options?: EmbedOptions;
};

export function playerPage({ kind, origin, self, show, episodes, options = {} }: EmbedPlayer): string {
  const { widget = null, list = true } = options;
  const asked = options.episode ? episodes.findIndex((e) => e.id === options.episode) : 0;
  const first = Math.max(0, asked);
  const lead = episodes[first];
  const withList = kind === "show" && list && widget !== "bar" && episodes.length > 1;
  // The place belongs to the episode that was asked for, not to whichever is first now.
  const start = asked < 0 ? 0 : Math.max(0, Math.min(Math.floor(options.start ?? 0), Math.max(0, (lead.seconds ?? 86_400) - 1)));
  const rows = withList
    ? `${widget ? `<button type="button" class="upnext" id="queue" aria-expanded="false" aria-controls="list">Up next<span id="upnext"></span>${line("M6 15l6-6 6 6")}</button>\n` : ""}<ol class="list" id="list" aria-label="Episodes">${episodes
        .map((e, k) => `<li><button type="button" aria-current="${k === first}"><span>${escapeHtml(e.title)}</span><small>${e.seconds ? `${Math.max(1, Math.round(e.seconds / 60))} min` : ""}</small></button></li>`)
        .join("")}</ol>
<div class="foot"><a href="${escapeHtml(show.href)}" ${external}>All episodes</a><a href="${origin}/shows/new" ${external}>Make your own show</a></div>`
    : "";
  const body = `<body${widget ? ` class="w w-${widget}"` : ""}>
<main class="card${withList ? "" : " solo"}">
<div class="head">
<a class="art" id="artlink" href="${escapeHtml(lead.href)}" ${external} tabindex="-1" aria-hidden="true"><img id="art" src="${escapeHtml(lead.art)}" alt=""></a>
<div class="words">
<a class="show" id="show" href="${escapeHtml(show.href)}" ${external}>${escapeHtml(show.title)}</a>
<a class="title" id="title" href="${escapeHtml(lead.href)}" ${external}>${escapeHtml(lead.title)}</a>
<p class="note" id="note"${lead.note ? "" : " hidden"}>${escapeHtml(lead.note)}</p>
<p class="said" id="said" role="alert" hidden></p>
</div>
<div class="ctl">
<button type="button" class="sq jump" id="back" aria-label="Back 15 seconds">−15</button>
${playButton()}
<button type="button" class="sq jump" id="fwd" aria-label="Forward 15 seconds">+15</button>
<span class="time" id="now">0:00</span>
<input class="seek" id="seek" type="range" min="0" max="1" step="1" value="0" aria-label="Seek">
<span class="time" id="len"></span>
<button type="button" class="sq" id="speed" aria-label="Speed 1 times. Change speed">1×</button>
</div>
${mark(origin)}
</div>
${rows}
${tools(widget)}
<div class="end" id="end" hidden>
<p>Want a show of your own?</p>
<div><a class="btn gold" href="${origin}/shows/new" ${external}>Make your own show</a><button type="button" class="btn" id="next">Next episode</button><button type="button" class="btn" id="again">Play again</button></div>
</div>
</main>
<audio id="audio" preload="none"></audio>
</body>`;
  return page(`${lead.title} | ${show.title}`, kind === "episode" ? lead.href : show.href, body, {
    kind, show: show.title, self, list: kind === "show" ? episodes : [lead], first: kind === "show" ? first : 0, start,
    widget, sizes: sizes(withList), resume: asked >= 0 && Boolean(options.resume), rate: options.rate ?? 1, height: withList ? 420 : 200,
  });
}

/** NEON Live. What it plays comes from /embed/live/now (lib/station.ts). */
export function stationPage(origin: string, self: string, { widget = null, resume = false }: Pick<EmbedOptions, "widget" | "resume"> = {}): string {
  const live = `${origin}/live`;
  const body = `<body${widget ? ` class="w w-${widget}"` : ""}>
<main class="card solo">
<div class="head">
<a class="art" href="${live}" ${external} tabindex="-1" aria-hidden="true"><img src="/embed-files/live.jpg" alt=""></a>
<div class="words">
<div class="top"><a class="show" id="show" href="${live}" ${external}>NEON Live</a><span class="air" id="air" data-on="false" role="img" aria-label="Off the air">ON AIR</span></div>
<a class="title" id="title" href="${live}" ${external}>Tuning in</a>
<p class="note" id="note">AI-made music</p>
<p class="said" id="said" role="alert" hidden></p>
</div>
<div class="ctl">${playButton(true)}<a class="btn wide-only" href="${live}" ${external}>Open NEON Live</a><a class="btn gold" href="${origin}/shows/new" ${external}>Make your own show</a></div>
${mark(origin)}
</div>
${tools(widget)}
<div class="end" id="end" hidden></div>
</main>
<audio id="audio" preload="none"></audio>
</body>`;
  return page("NEON Live", live, body, { kind: "live", show: "NEON Live", self, list: [], widget, resume, sizes: sizes(false), height: 200 });
}

/** What a player says when there's nothing it may play. */
export function noticePage(origin: string, text: string, link: { label: string; href: string } = { label: "Hear what's on NEON", href: `${origin}/browse` }): string {
  const body = `<body>
<main class="card solo">
<div class="end"><p>${escapeHtml(text)}</p><div><a class="btn gold" href="${escapeHtml(link.href)}" ${external}>${escapeHtml(link.label)}</a></div></div>
</main>
</body>`;
  return page("NEON", link.href, body);
}
