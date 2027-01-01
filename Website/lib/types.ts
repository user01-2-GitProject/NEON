export type { Cadence } from "./cadence";
import type { Cadence } from "./cadence";
import type { ScriptQa } from "./script-qa";
import type { FixRequest } from "@/lib/council-runner";
export type NarrationMode = "auto" | "external";
// "scheduled": made ahead, finished, waiting for its slot (lib/publish-due.ts).
export type EpisodeStatus = "draft" | "scheduled" | "published" | "failed";
export type RunStatus = "queued" | "running" | "done" | "failed";

export interface Show {
  id: string;
  user_id: string | null;
  title: string;
  description: string;
  style_guide: string;
  voice_id: string | null;
  hosts?: { name: string; voice: string }[] | null;
  /** Genre slugs from lib/genres.ts the owner picked (at most 3). */
  genres?: string[] | null;
  /** "Listen on" links (migration 0012); null until the owner pastes them. */
  apple_podcasts_url?: string | null;
  spotify_url?: string | null;
  narration_mode: NarrationMode;
  cadence: Cadence;
  schedule_time: string;
  timezone: string;
  target_minutes: number;
  rss_token: string;
  is_public: boolean;
  image_url: string | null;
  default_episode_art_url?: string | null;
  video_url: string | null;
  /** Opted in to the fact-check council: auto episodes stay drafts until it passes them. */
  fact_check_council: boolean;
  /** The site owner switched the crew off for a show that would otherwise require it. */
  fact_check_override?: boolean;
  fact_check_strict?: boolean;
  /** ISO weekdays (1 = Mon … 7 = Sun) for cadence "days". */
  air_days?: number[] | null;
  /** True for shows made and run by NEON itself — shows a badge next to the title. */
  is_official?: boolean;
  next_run_at: string | null;
  is_active: boolean;
  created_at: string;
  slug?: string | null;
}

export type PronunciationMatchMode = "word" | "substring";

export interface Pronunciation {
  id: string;
  show_id: string;
  term: string;
  say_as: string;
  match_mode: PronunciationMatchMode;
  created_at: string;
}

export interface Briefing {
  id: string;
  show_id: string;
  filename: string;
  content_md: string;
  is_active: boolean;
  uploaded_at: string;
}

export interface Episode {
  /** Who read it (VoicesUsed in lib/voices.ts), as JSON. */
  voices?: string | null;
  image_url?: string | null;
  id: string;
  show_id: string;
  title: string;
  script: string;
  show_notes: string;
  audio_url: string | null;
  duration_seconds: number | null;
  byte_size: number | null;
  status: EpisodeStatus;
  /** True for episodes marked NEON-official by the owner — shows a badge next to the title. */
  is_official?: boolean;
  /** Owner pinned it: exempt from the 48-hour cleanup of "about today" shows. */
  keep?: boolean;
  scheduled_for: string | null;
  published_at: string | null;
  created_at: string;
  /** Fact-check flags shown with the episode (JSON text; lib/corrections.ts). */
  corrections?: string | null;
  /** Existing recording stays live until a fresh check approves replacement. */
  pending_correction?: string | null;
}

export interface Run {
  id: string;
  show_id: string;
  episode_id: string | null;
  status: RunStatus;
  briefing_snapshot: string | null;
  model: string | null;
  tts_provider: string | null;
  cost_cents: number | null;
  error: string | null;
  /** B1 QA notes for the owner, written when the finished script was checked. */
  script_qa: ScriptQa | null;
  /** The owner asked Rockefeller to act on the notes. */
  fix_request: FixRequest | null;
  scheduled_for: string | null;
  attempt_count: number;
  next_attempt_at: string | null;
  started_at: string;
  finished_at: string | null;
}
