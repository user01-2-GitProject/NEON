// A show's pages on Apple Podcasts and Spotify, shown as "Listen on" buttons
// beside the NEON player. Only those two sites' own show links are kept, so
// the buttons can never point anywhere else.

export type ListenLinkKind = "apple" | "spotify";

const RULES: Record<ListenLinkKind, { hosts: RegExp; path: RegExp; example: string; name: string }> = {
  apple: {
    hosts: /^podcasts\.apple\.com$/,
    path: /^\/[a-z]{2}\/podcast\/(?:[^/]+\/)?id\d+\/?$/,
    example: "https://podcasts.apple.com/us/podcast/your-show/id123456789",
    name: "Apple Podcasts",
  },
  spotify: {
    hosts: /^open\.spotify\.com$/,
    path: /^\/show\/[A-Za-z0-9]{22}\/?$/,
    example: "https://open.spotify.com/show/…",
    name: "Spotify",
  },
};

/** Clean a pasted link: empty clears it; a wrong site says exactly what was expected. */
export function parseListenLink(kind: ListenLinkKind, raw: unknown): { value: string | null } | { error: string } {
  const text = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw).trim();
  if (!text) return { value: null };
  const rule = RULES[kind];
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { error: `That isn't a link. Paste your show's ${rule.name} page, like ${rule.example}` };
  }
  if (url.protocol !== "https:" || !rule.hosts.test(url.hostname) || !rule.path.test(url.pathname)) {
    return { error: `That isn't a ${rule.name} show page. It should look like ${rule.example}` };
  }
  return { value: `https://${url.hostname}${url.pathname.replace(/\/$/, "")}` };
}
