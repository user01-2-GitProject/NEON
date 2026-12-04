// Shared API response contracts for the NEON catalog.

// Source of truth for both Website (Next.js) and MobileApp (Expo).
// Keep these in sync with the server's /api/* routes; do not redefine per-app.

export type Cadence =
  | "twice_daily"
  | "daily"
  | "weekdays"
  | "twice_weekly"
  | "weekly"
  | "days"
  | "manual";

export type BrowseShow = {
  id: string;
  title: string;
  description: string | null;
  rss_token: string;
  published_count: number;
  latest_at: string | null;
  following: boolean;
  image_url: string | null;
  is_official: boolean;
};

export type FeedEpisode = {
  id: string;
  title: string;
  published_at: string | null;
  show_id: string;
  show_title: string;
  rss_token: string;
  audio_url: string | null;
  show_image_url: string | null;
  show_is_official: boolean;
};

export type ShowDetail = {
  show: { id: string; title: string; description: string | null; rss_token: string; image_url: string | null; is_official: boolean };
  episodes: FeedEpisode[];
};

export type RailShow = {
  id: string;
  title: string;
  description: string | null;
  cadence: Cadence;
  air_days: number[] | null;
  target_minutes: number;
  is_official: boolean;
  image_url: string;
  episode_count: number;
  latest_at: string | null;
};

export type RailEpisode = {
  id: string;
  title: string;
  show_id: string;
  show_title: string;
  is_official: boolean;
  image_url: string;
  published_at: string | null;
};

export type HomeRails = {
  your_shows: RailShow[];
  official: RailShow[];
  fresh_episodes: RailEpisode[];
  everything: RailShow[];
};

export type LiveSession = {
  id: string;
  show_id: string | null;
  title: string;
  status: "scheduled" | "live" | "ended";
  max_participants: number;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
};

export type LiveParticipant = {
  id: string;
  display_name: string;
  kind: "human" | "agent";
  role: "host" | "guest" | "listener";
  muted: boolean;
  away: boolean;
};

export type LiveTurn = {
  seq: number;
  kind: "speech" | "chat" | "system";
  text: string;
  created_at: string;
  participant: { id: string; display_name: string; kind: "human" | "agent"; role: "host" | "guest" | "listener" };
};

export type LivePostKind = "speech" | "chat";

export type ShowSummary = Pick<BrowseShow, "id" | "title" | "description" | "rss_token" | "image_url" | "is_official">;

export type Me = { id: string; email: string; role: string; realRole?: string; viewAs?: "admin" | "free" | "subscriber"; plan?: string };

export type ViewAs = "admin" | "free" | "subscriber";