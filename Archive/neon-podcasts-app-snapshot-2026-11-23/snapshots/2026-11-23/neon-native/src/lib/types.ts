// Shared contract for the NEON native listener app (v0: reads the public per-show RSS feed,
// served by the web app at GET /feed/<rss_token>). Later this will come from the token JSON API.

export type Episode = {
  id: string; // <guid>
  title: string;
  notes: string; // <description>, plain text
  audioUrl: string; // <enclosure url>
  audioType: string; // <enclosure type>, default "audio/mpeg"
  byteSize: number; // <enclosure length>
  durationSeconds: number | null; // <itunes:duration>, seconds or HH:MM:SS
  publishedAt: string; // ISO 8601, from <pubDate>
};

export type Show = {
  feedUrl: string; // the URL the user added
  title: string;
  description: string;
  imageUrl: string | null; // <itunes:image href>
  episodes: Episode[]; // newest first
};
