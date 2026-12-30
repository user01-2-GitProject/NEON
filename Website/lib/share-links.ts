// Everything the share menu offers for one episode, one show or NEON Live:
// links, embed code, the site widget, the QR code and where to subscribe.
// No database and no server code, so pages can import it too.
// The contract with the pages is docs/SHARE-CONTRACT.md.

export const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || "https://needlesslyengineeredonlinenetwork.com").replace(/\/+$/, "");

export type ShareKind = "episode" | "show" | "live";
/** NEON Live has no id of its own, so its addresses use this word. */
export const LIVE_ID = "station";

export type ShareTarget = {
  kind: ShareKind;
  id: string;
  title: string;
  /** The show an episode belongs to. */
  show: { id: string; title: string } | null;
  description: string;
  /** Changes with the title and the picture, so apps fetch a new preview. */
  version: string;
  seconds: number | null;
  /** What podcast apps subscribe to. NEON Live has none. */
  feed: { url: string; apple: string | null; spotify: string | null } | null;
  embeds: boolean;
};

/** The <link> tag WordPress and others look for when a NEON address is pasted. */
export function playerLink(kind: ShareKind, id: string, at = 0): Record<string, string> {
  return { "application/json+oembed": `${SITE_ORIGIN}/oembed?url=${encodeURIComponent(withMoment(`${SITE_ORIGIN}${pagePath(kind, id)}`, at))}` };
}

export type EmbedShape = { id: "wide" | "narrow"; label: string; width: string; height: number };

const SHAPES: Record<ShareKind, EmbedShape[]> = {
  episode: [
    { id: "wide", label: "For a post", width: "100%", height: 200 },
    { id: "narrow", label: "For a sidebar", width: "300", height: 500 },
  ],
  show: [
    { id: "wide", label: "For a post", width: "100%", height: 420 },
    { id: "narrow", label: "For a sidebar", width: "300", height: 480 },
  ],
  live: [
    { id: "wide", label: "For a post", width: "100%", height: 200 },
    { id: "narrow", label: "For a sidebar", width: "300", height: 500 },
  ],
};

export const embedHeight = (kind: ShareKind) => SHAPES[kind][0].height;

const attr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** "83", "1:23", "1m23s" and "1h2m3s" all work after ?t=. Anything else is the beginning. */
export function parseMoment(raw: string | null | undefined): number {
  const text = (raw ?? "").trim().toLowerCase();
  if (/^\d{1,6}$/.test(text)) return Number(text);
  const clock = text.match(/^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})$/);
  if (clock) return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  const words = text.match(/^(?:(\d{1,2})h)?(?:(\d{1,3})m)?(?:(\d{1,5})s)?$/);
  return words ? Number(words[1] ?? 0) * 3600 + Number(words[2] ?? 0) * 60 + Number(words[3] ?? 0) : 0;
}

export function pagePath(kind: ShareKind, id: string): string {
  return kind === "live" ? "/live" : `/${kind === "episode" ? "episodes" : "shows"}/${id}`;
}

export function embedPath(kind: ShareKind, id: string): string {
  return kind === "live" ? "/embed/live" : `/embed/${kind}/${id}`;
}

const withMoment = (url: string, seconds: number) => (seconds > 0 ? `${url}?t=${Math.floor(seconds)}` : url);

/** The 1200 × 630 picture that link previews show, or the square cover, made small. */
export function shareArtPath(kind: ShareKind, id: string, shape: "card" | "square", version: string): string {
  return kind === "live" ? (shape === "card" ? "/og-image.png" : "/embed-files/live.jpg") : `/share-art/${kind}/${id}/${shape}.jpg?v=${version}`;
}

export function embedHtml(target: Pick<ShareTarget, "kind" | "id" | "title">, origin: string, shape: Pick<EmbedShape, "width" | "height">, at = 0): string {
  const src = withMoment(`${origin}${embedPath(target.kind, target.id)}`, target.kind === "episode" ? at : 0);
  return `<iframe src="${attr(src)}" width="${shape.width}" height="${shape.height}" style="border:0;max-width:100%" loading="lazy" referrerpolicy="no-referrer" title="${attr(`${target.title} on NEON`)}"></iframe>`;
}

export const WIDGET_POSITIONS = ["right", "left", "bottom"] as const;
export const WIDGET_SIZES = ["compact", "full"] as const;

export function widgetHtml(showId: string, origin: string, position: (typeof WIDGET_POSITIONS)[number] = "right", size: (typeof WIDGET_SIZES)[number] = "compact"): string {
  return `<script async src="${origin}/widget.js" data-show="${showId}" data-position="${position}" data-size="${size}"></script>`;
}

export type ShareLink = { id: string; label: string; href: string };

/** Ready-made links to the big apps. Each opens that app with the words filled in; nothing is posted until the person does it. */
export function appLinks(text: string, url: string): ShareLink[] {
  const t = encodeURIComponent(text);
  const u = encodeURIComponent(url);
  const both = encodeURIComponent(`${text}\n${url}`);
  return [
    { id: "x", label: "X", href: `https://x.com/intent/post?text=${t}&url=${u}` },
    { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { id: "threads", label: "Threads", href: `https://www.threads.com/intent/post?text=${t}&url=${u}` },
    { id: "bluesky", label: "Bluesky", href: `https://bsky.app/intent/compose?text=${both}` },
    { id: "reddit", label: "Reddit", href: `https://www.reddit.com/submit?title=${t}&url=${u}` },
    { id: "linkedin", label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${both}` },
    { id: "telegram", label: "Telegram", href: `https://t.me/share/url?url=${u}&text=${t}` },
    { id: "sms", label: "Text message", href: `sms:?&body=${both}` },
    { id: "email", label: "Email", href: `mailto:?subject=${t}&body=${both}` },
  ];
}

/** Podcast apps that open straight on a feed, plus the show's own Apple and Spotify pages. */
export function subscribeLinks(feed: NonNullable<ShareTarget["feed"]>, title: string): ShareLink[] {
  const bare = feed.url.replace(/^https?:\/\//, "");
  const url = encodeURIComponent(feed.url);
  return [
    { id: "apple", label: "Apple Podcasts", href: feed.apple ?? `podcast://${bare}` },
    ...(feed.spotify ? [{ id: "spotify", label: "Spotify", href: feed.spotify }] : []),
    { id: "overcast", label: "Overcast", href: `overcast://x-callback-url/add?url=${url}` },
    { id: "pocketcasts", label: "Pocket Casts", href: `pktc://subscribe/${bare}` },
    { id: "antennapod", label: "AntennaPod", href: `https://antennapod.org/deeplink/subscribe?url=${url}&title=${encodeURIComponent(title)}` },
  ];
}

export function shareMenu(target: ShareTarget, origin: string = SITE_ORIGIN, at = 0) {
  const { kind, id, title, show, version } = target;
  const moment = kind === "episode" ? Math.max(0, Math.min(Math.floor(at), Math.max(0, (target.seconds ?? 359_999) - 1))) : 0;
  const url = `${origin}${pagePath(kind, id)}`;
  const link = withMoment(url, moment);
  const text = show ? `${title}, from ${show.title} on NEON` : kind === "live" ? "NEON Live" : `${title} on NEON`;
  const qr = `${origin}/qr/${kind}/${id}`;
  return {
    kind,
    id,
    title,
    show,
    description: target.description,
    /** Hand these three to navigator.share() where the device has it. */
    native: { title, text, url: link },
    url,
    link,
    moment,
    can_start_at: kind === "episode",
    seconds: target.seconds,
    picture: { card: `${origin}${shareArtPath(kind, id, "card", version)}`, square: `${origin}${shareArtPath(kind, id, "square", version)}` },
    apps: appLinks(text, link),
    qr: { svg: withMoment(qr, moment), png: `${qr}?format=png${moment ? `&t=${moment}` : ""}` },
    subscribe: target.feed ? { feed_url: target.feed.url, apps: subscribeLinks(target.feed, show?.title ?? title) } : null,
    embed: target.embeds
      ? {
          preview_url: withMoment(`${origin}${embedPath(kind, id)}`, moment),
          shapes: SHAPES[kind].map((shape) => ({ ...shape, html: embedHtml(target, origin, shape, moment) })),
        }
      : null,
    widget:
      target.embeds && kind !== "live"
        ? { show_id: show?.id ?? id, html: widgetHtml(show?.id ?? id, origin), positions: WIDGET_POSITIONS, sizes: WIDGET_SIZES }
        : null,
  };
}

export type ShareMenu = ReturnType<typeof shareMenu>;

const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const ADDRESSES: [ShareKind | "listen", RegExp][] = [
  ["episode", new RegExp(`^/(?:episodes|embed/episode)/(${UUID})/?$`, "i")],
  ["show", new RegExp(`^/(?:shows|embed/show)/(${UUID})/?$`, "i")],
  ["live", /^\/(?:embed\/)?live()\/?$/],
  ["listen", /^\/listen\/([0-9a-z]{8,64})\/?$/i],
];

/** What a pasted NEON address points at, or null when it isn't one that can be shared. */
export function readAddress(raw: string, hosts: string[]): { kind: ShareKind | "listen"; id: string; at: number } | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const site = new URL(SITE_ORIGIN).hostname.replace(/^www\./, "");
  if (!/^https?:$/.test(url.protocol) || ![site, `www.${site}`, ...hosts].includes(url.hostname)) return null;
  for (const [kind, pattern] of ADDRESSES) {
    const match = url.pathname.match(pattern);
    if (match) return { kind, id: kind === "live" ? LIVE_ID : match[1].toLowerCase(), at: parseMoment(url.searchParams.get("t")) };
  }
  return null;
}
