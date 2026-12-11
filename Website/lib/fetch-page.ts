import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { extractDocumentText, htmlToText, capText, type Extracted } from "@/lib/documents";

// Fetch a public web page (or PDF) an owner pasted as source material.
// Guarded against reaching private networks: http(s) only, default ports,
// every hop's host must resolve to public addresses, redirects re-checked,
// small size and time limits.

const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

function isPrivateIpv4(a: number, b: number, c: number): boolean {
  return (
    a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || (b === 0 && c === 2))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

/** The eight 16-bit groups of an IPv6 address, or null if it doesn't parse. */
function ipv6Groups(v: string): number[] | null {
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (dotted) {
    if (isIP(dotted[1]) !== 4) return null;
    const [a, b, c, d] = dotted[1].split(".").map(Number);
    v = `${v.slice(0, dotted.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = v.split("::");
  if (halves.length > 2) return null;
  const parse = (s: string) => (s === "" ? [] : s.split(":").map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)));
  const head = parse(halves[0]);
  const tail = halves.length === 2 ? parse(halves[1]) : [];
  const groups = halves.length === 2 ? [...head, ...Array(8 - head.length - tail.length).fill(0), ...tail] : head;
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null;
}

export function isPrivateAddress(ip: string): boolean {
  const v = ip.toLowerCase();
  if (isIP(v) === 4) {
    const [a, b, c] = v.split(".").map(Number);
    return isPrivateIpv4(a, b, c);
  }
  if (isIP(v) === 6) {
    // Prefix string checks miss real forms: URL normalizes the mapped
    // loopback to ::ffff:7f00:1, and link-local is fe80::/10, not fe80:.
    // Parse the groups and check the ranges (and embedded IPv4) properly.
    const g = ipv6Groups(v);
    if (!g) return true;
    const embedded = (hi: number, lo: number) => isPrivateIpv4(hi >> 8, hi & 0xff, lo >> 8);
    if (g.slice(0, 7).every((x) => x === 0) && g[7] <= 1) return true; // :: and ::1
    if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return embedded(g[6], g[7]); // v4-mapped
    if (g[0] === 0x64 && g[1] === 0xff9b) return true; // NAT64 (well-known /96 and local-use /48 embed an IPv4)
    if (g[0] === 0x2002) return embedded(g[1], g[2]); // 6to4 embeds the IPv4 in groups 1-2
    return (
      (g[0] & 0xfe00) === 0xfc00 || // unique-local fc00::/7
      (g[0] & 0xffc0) === 0xfe80 || // link-local fe80::/10
      (g[0] & 0xffc0) === 0xfec0 || // site-local fec0::/10 (deprecated)
      (g[0] & 0xff00) === 0xff00 || // multicast ff00::/8
      (g[0] === 0x100 && g[1] === 0 && g[2] === 0 && g[3] === 0) || // discard 100::/64
      (g[0] === 0x2001 && g[1] === 0xdb8) // documentation 2001:db8::/32
    );
  }
  return true;
}

type Resolver = (host: string) => Promise<string[]>;
const defaultResolver: Resolver = async (host) => (await lookup(host, { all: true })).map((r) => r.address);

export async function checkPublicUrl(raw: string, resolve: Resolver = defaultResolver): Promise<URL | string> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return "That doesn't look like a web address. It should start with https://";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "Only web links (https://…) can be added.";
  if (url.username || url.password) return "Links with a username or password can't be added.";
  if (url.port && !["80", "443"].includes(url.port)) return "That link uses an unusual port and can't be added.";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  let addresses: string[];
  try {
    addresses = isIP(host) ? [host] : await resolve(host);
  } catch {
    return "We couldn't find that website. Check the link.";
  }
  if (!addresses.length || addresses.some(isPrivateAddress)) return "That link points somewhere we can't open.";
  return url;
}

export async function fetchPageText(raw: string, resolve: Resolver = defaultResolver): Promise<Extracted & { title?: string }> {
  let current = raw;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const checked = await checkPublicUrl(current, resolve);
    if (typeof checked === "string") return { error: checked };
    let res: Response;
    try {
      res = await fetch(checked, {
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { "User-Agent": "NEON-Podcasts/1.0 (+source material fetch)", Accept: "text/html,application/pdf,text/plain;q=0.9,*/*;q=0.5" },
      });
    } catch {
      return { error: "That page wouldn't open for us. Paste the text instead." };
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, checked).href;
      continue;
    }
    if (!res.ok) return { error: "That page wouldn't open for us. Paste the text instead." };

    const declared = Number(res.headers.get("content-length") || 0);
    if (declared > MAX_BYTES) return { error: "That page is too big to read. Paste the part you need instead." };
    const reader = res.body?.getReader();
    if (!reader) return { error: "That page was empty." };
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) {
        await reader.cancel();
        return { error: "That page is too big to read. Paste the part you need instead." };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const c of chunks) {
      bytes.set(c, offset);
      offset += c.length;
    }

    const type = (res.headers.get("content-type") || "").toLowerCase();
    if (type.includes("pdf")) return extractDocumentText(bytes, "page.pdf", "application/pdf");
    const body = new TextDecoder("utf-8").decode(bytes);
    if (type.includes("html") || /<html[\s>]/i.test(body.slice(0, 2000))) {
      const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1];
      const text = htmlToText(body);
      if (!text) return { error: "We couldn't find any text on that page. Paste it instead." };
      return { ...capText(text), title: title ? htmlToText(title).slice(0, 120) : undefined };
    }
    if (type.startsWith("text/") || !type) return capText(body);
    return { error: "That link isn't a page or document we can read. Paste the text instead." };
  }
  return { error: "That link redirects too many times. Paste the text instead." };
}
