import { XMLParser, XMLValidator } from "fast-xml-parser";
import type { Episode, Show } from "./types";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  parseTagValue: false,
  parseAttributeValue: false,
});

function text(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (value && typeof value === "object" && "#text" in value) {
    return text(value["#text"]);
  }
  return "";
}

function durationSeconds(value: unknown): number | null {
  const raw = text(value).trim();
  if (!raw) return null;
  const parts = raw.split(":");
  if (parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) return null;
  const seconds = parts.reduce((total, part) => total * 60 + Number(part), 0);
  return Number.isFinite(seconds) ? seconds : null;
}

/** Episode notes from other podcast hosts are often HTML; the app renders plain text. */
export function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>|<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function parseFeed(xml: string, feedUrl: string): Show {
  if (XMLValidator.validate(xml) !== true) throw new Error("Not a podcast feed");

  let channel: any;
  try {
    channel = parser.parse(xml)?.rss?.channel;
  } catch {
    throw new Error("Not a podcast feed");
  }
  if (!channel || typeof channel !== "object" || Array.isArray(channel)) {
    throw new Error("Not a podcast feed");
  }

  const items = channel.item == null ? [] : Array.isArray(channel.item) ? channel.item : [channel.item];
  const episodes: Episode[] = items.flatMap((item: any) => {
    const audioUrl = text(item?.enclosure?.url).trim();
    if (!audioUrl) return [];

    const size = Number(item?.enclosure?.length);
    const date = new Date(text(item?.pubDate));
    return [{
      id: text(item?.guid).trim() || audioUrl,
      title: text(item?.title),
      notes: plainText(text(item?.description)),
      audioUrl,
      audioType: text(item?.enclosure?.type).trim() || "audio/mpeg",
      byteSize: Number.isFinite(size) ? size : 0,
      durationSeconds: durationSeconds(item?.["itunes:duration"]),
      publishedAt: Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString(),
    }];
  });
  episodes.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  return {
    feedUrl,
    title: text(channel.title),
    description: text(channel.description),
    imageUrl: text(channel["itunes:image"]?.href) || null,
    episodes,
  };
}

export async function fetchShow(feedUrl: string): Promise<Show> {
  const response = await fetch(feedUrl);
  if (!response.ok) throw new Error(`Failed to fetch podcast feed: HTTP ${response.status}`);
  return parseFeed(await response.text(), feedUrl);
}
