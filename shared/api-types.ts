export type BrowseShow = {
  id: string;
  title: string;
  description: string | null;
  rss_token: string;
  published_count: number;
  latest_at: string | null;
  following: boolean;
  image_url?: string | null;
  is_official?: boolean;
};

export type ShowSummary = Pick<BrowseShow, "id" | "title" | "description" | "rss_token" | "image_url" | "is_official">;

export type ViewAs = "admin" | "free" | "subscriber";
export type Me = { id: string; email: string; role: string; realRole?: string; viewAs?: ViewAs; plan?: string };

export type FeedEpisode = {
  id: string;
  title: string;
  published_at: string | null;
  show_id: string;
  show_title: string;
  rss_token: string;
  audio_url: string | null;
  show_image_url?: string | null;
  show_is_official?: boolean;
  image_url?: string | null;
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
  is_channel?: boolean;
};

export type LiveBumper = { id: string; text: string; audio_url: string };
