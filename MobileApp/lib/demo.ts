// Preview mode: a pretend NEON backend that lives inside the app.
//
// Real sign-in is the next big piece of work, so until it lands this lets
// anyone open every screen (home, browse, shows, playback, Live Show,
// library, settings) on an emulator or phone without an account. The app
// enters preview mode by storing DEMO_TOKEN as its token; lib/api.ts sends
// every request made with that token here instead of over the network.
//
// Pure TypeScript (no React Native imports) so tests can run it directly.
import type { BrowseShow, FeedEpisode, LiveParticipant, LiveSession, LiveTurn, Me, MyShow, ShowSummary } from "./api";
import type { HomeEpisode, HomeRails, HomeShow } from "./home";

export const DEMO_TOKEN = "neon_preview_mode";
export const isDemoToken = (token: string | null | undefined): boolean => token === DEMO_TOKEN;

// The bundled preview clip. lib/demo-audio.ts swaps in the real asset URI at
// startup (it needs expo-asset, which tests don't load).
let audioUri = "";
export function setDemoAudioUri(uri: string) {
  audioUri = uri;
}
// Same idea for show artwork (the NEON "N").
let artUri = "";
export function setDemoArtUri(uri: string) {
  artUri = uri;
}
const withArt = (show: DemoShow): DemoShow => ({ ...show, image_url: artUri });

export class DemoHttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type DemoShow = HomeShow & { rss_token: string; genre: string };

const SHOWS: DemoShow[] = [
  { id: "demo-show-1", title: "District Daily Dose", description: "Ten minutes on what happened in DC today.", is_official: true, image_url: "", rss_token: "demo-feed-1", genre: "news" },
  { id: "demo-show-2", title: "5:01 Diamond Hands", description: "The market close, explained after the bell.", is_official: true, image_url: "", rss_token: "demo-feed-2", genre: "business" },
  { id: "demo-show-3", title: "Never Hurt a Fly", description: "True crime with the gore left out.", is_official: true, image_url: "", rss_token: "demo-feed-3", genre: "crime" },
  { id: "demo-show-4", title: "Rarely Make History", description: "The footnotes of history, told properly.", is_official: true, image_url: "", rss_token: "demo-feed-4", genre: "history" },
  { id: "demo-show-5", title: "4 Season Parenting", description: "Parenting through every weather.", is_official: true, image_url: "", rss_token: "demo-feed-5", genre: "hg" },
  { id: "demo-show-6", title: "Garage Robotics Hour", description: "A listener-made show about weekend robots.", is_official: false, image_url: "", rss_token: "demo-feed-6", genre: "tech" },
  { id: "demo-show-7", title: "Pocket Comedy Club", description: "Five-minute sets from new comics.", is_official: false, image_url: "", rss_token: "demo-feed-7", genre: "comedy" },
];

const EPISODE_TITLES = [
  "Budget fights and the week ahead",
  "Earnings season, without the jargon",
  "The case of the missing ledger",
  "Pigeons that carried the news",
  "Snow days and screen time",
];

const day = 24 * 60 * 60 * 1000;
const BASE_TIME = Date.parse("2026-12-01T12:00:00Z");

function episodesFor(raw: DemoShow): FeedEpisode[] {
  const show = withArt(raw);
  const n = Number(show.id.split("-").pop());
  return [0, 1, 2].map((k) => ({
    id: `${show.id}-ep-${k + 1}`,
    title: k === 0 ? EPISODE_TITLES[(n - 1) % EPISODE_TITLES.length] : `Episode ${3 - k}: ${show.title} preview`,
    published_at: new Date(BASE_TIME - (n + k * 3) * day).toISOString(),
    show_id: show.id,
    show_title: show.title,
    rss_token: show.rss_token,
    audio_url: audioUri || null,
    show_image_url: show.image_url || null,
    show_is_official: show.is_official,
  }));
}

// Per-preview state, reset by resetDemo() (tests) or a fresh app start.
type State = {
  following: Set<string>;
  joined: LiveParticipant | null;
  timeline: LiveTurn[];
  scripted: number;
  liveStartedAt: number;
  myShows: DemoMyShow[];
  /** The full setup of each show made in preview (what show settings edits). */
  specs: Map<string, Record<string, unknown>>;
  runs: Map<string, DemoRun>;
  episodesToday: number;
};

// Show creator: shows made in preview mode live only in memory.
type DemoMyShow = MyShow;
type DemoRun = { showId: string; status: "running" | "done" | "cancelled"; polls: number; audioSteps: number; episodeId: string | null };
export const DEMO_EPISODE_LIMIT = 5;
export const DEMO_SHOW_LIMIT = 3;

const freshState = (): State => ({
  following: new Set(["demo-show-1", "demo-show-3"]),
  joined: null,
  timeline: [],
  scripted: 0,
  liveStartedAt: Date.now(),
  myShows: [],
  specs: new Map(),
  runs: new Map(),
  episodesToday: 0,
});
let state = freshState();

export function resetDemo(now = Date.now()) {
  state = freshState();
  state.liveStartedAt = now;
}

const ME: Me = { id: "demo-user", email: "preview@neon.local", role: "listener", plan: "free" };

function browseShow(raw: DemoShow): BrowseShow {
  const show = withArt(raw);
  const eps = episodesFor(show);
  return {
    id: show.id,
    title: show.title,
    description: show.description,
    rss_token: show.rss_token,
    published_count: eps.length,
    latest_at: eps[0].published_at,
    following: state.following.has(show.id),
    image_url: show.image_url || null,
    is_official: show.is_official,
  };
}

function homeEpisode(e: FeedEpisode): HomeEpisode {
  return {
    id: e.id,
    title: e.title,
    show_id: e.show_id,
    show_title: e.show_title,
    is_official: Boolean(e.show_is_official),
    image_url: e.show_image_url ?? "",
    published_at: e.published_at,
  };
}

function rails(): HomeRails {
  const latest = SHOWS.flatMap(episodesFor).sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
  return {
    your_shows: SHOWS.filter((s) => state.following.has(s.id)).map(withArt),
    official: SHOWS.filter((s) => s.is_official).map(withArt),
    everything: SHOWS.map(withArt),
    fresh_episodes: latest.slice(0, 10).map(homeEpisode),
  };
}

// --- Live Show ---------------------------------------------------------------

const LIVE_SESSIONS: LiveSession[] = [
  { id: "demo-live-1", show_id: "demo-show-1", title: "NEON Live: the morning desk", status: "live", max_participants: 8, started_at: new Date(BASE_TIME).toISOString(), ended_at: null, created_at: new Date(BASE_TIME).toISOString() },
  { id: "demo-live-2", show_id: "demo-show-2", title: "Diamond Hands after hours", status: "scheduled", max_participants: 6, started_at: null, ended_at: null, created_at: new Date(BASE_TIME).toISOString() },
  { id: "demo-live-3", show_id: "demo-show-4", title: "History call-in (replay)", status: "ended", max_participants: 6, started_at: new Date(BASE_TIME - day).toISOString(), ended_at: new Date(BASE_TIME - day + 3600e3).toISOString(), created_at: new Date(BASE_TIME - day).toISOString() },
];

const HOSTS: LiveParticipant[] = [
  { id: "demo-p-ava", display_name: "Ava (host)", kind: "agent", role: "host", muted: false, away: false },
  { id: "demo-p-rex", display_name: "Rex (co-host)", kind: "agent", role: "host", muted: false, away: false },
];

// One scripted turn every 4 seconds after the preview starts, looping.
const SCRIPT: { who: 0 | 1; kind: LiveTurn["kind"]; text: string }[] = [
  { who: 0, kind: "system", text: "The show is live." },
  { who: 0, kind: "speech", text: "Good morning, this is the NEON morning desk, and you're hearing a preview." },
  { who: 1, kind: "speech", text: "Everything here is pretend data, so nothing you do reaches the real servers." },
  { who: 0, kind: "speech", text: "Join with a name below and you can drop a message in the chat." },
  { who: 1, kind: "speech", text: "Real sign-in and the show creator come next. This is the skeleton." },
];
export const DEMO_TURN_EVERY_MS = 4000;

// Builds the transcript lazily: every call adds the scripted lines that have
// come due since the last call, so posted chat and scripted speech share one
// increasing seq like the real server's.
function materialize(now: number): LiveTurn[] {
  const elapsed = Math.max(0, now - state.liveStartedAt);
  const due = Math.min(60, Math.floor(elapsed / DEMO_TURN_EVERY_MS) + 1);
  while (state.scripted < due) {
    const i = state.scripted++;
    const line = SCRIPT[i % SCRIPT.length];
    const who = HOSTS[line.who];
    const seq = state.timeline.length + 1;
    const speech = line.kind === "speech" && Boolean(audioUri);
    state.timeline.push({
      id: `demo-turn-${seq}`,
      seq,
      kind: line.kind,
      text: line.text,
      created_at: new Date(state.liveStartedAt + i * DEMO_TURN_EVERY_MS).toISOString(),
      audio_status: speech ? "ready" : "none",
      audio_url: speech ? audioUri : null,
      participant: { id: who.id, display_name: who.display_name, kind: who.kind, role: who.role },
    });
  }
  return state.timeline;
}

function liveSession(id: string): LiveSession {
  const session = LIVE_SESSIONS.find((s) => s.id === id);
  if (!session) throw new DemoHttpError(404, "We couldn't find that live show.");
  return session;
}

// --- Show creator ------------------------------------------------------------

// A pretend episode: the script is "written" after two status checks and the
// audio "recorded" after three audio calls, then it plays the bundled clip.
function creatorRoute(method: string, parts: string[], body: Record<string, unknown>, now: number): unknown {
  const route = `${method} /${parts.slice(1).join("/")}`;
  if (route === "GET /me/shows") return { shows: state.myShows, show_limit: DEMO_SHOW_LIMIT };
  if (route === "GET /me/usage") {
    return { episodes_today: state.episodesToday, cost_cents_today: 0, episode_limit: DEMO_EPISODE_LIMIT, cost_limit: 100, role: "member" };
  }
  if (route === "POST /shows/spec") {
    const spec = (body.spec ?? {}) as Record<string, unknown>;
    const title = String(spec.title ?? "").trim();
    if (!title) throw new DemoHttpError(400, "title is required");
    if (state.myShows.length >= DEMO_SHOW_LIMIT) {
      throw new DemoHttpError(403, `Free accounts can have ${DEMO_SHOW_LIMIT} shows. Delete one to make another.`);
    }
    const id = `demo-mine-${state.myShows.length + 1}`;
    const show: DemoMyShow = {
      id,
      title,
      description: String(spec.tagline ?? ""),
      image_url: artUri || null,
      rss_token: `${id}-feed`,
      cadence: String(spec.cadence ?? "manual"),
      schedule_time: String(spec.schedule_time ?? "08:00"),
      timezone: String(spec.timezone ?? "UTC"),
      next_run_at: null,
      latest_episode: null,
      latest_run: null,
    };
    state.myShows.unshift(show);
    state.specs.set(id, { ...spec, title, image_url: "" });
    return { show: { id, title } };
  }
  if (method === "GET" && parts[1] === "shows" && parts[3] === "voices" && parts.length === 4) {
    return { voices: [] };
  }
  if (parts[1] === "shows" && parts[3] === "spec" && parts.length === 4) {
    const show = state.myShows.find((s) => s.id === parts[2]);
    const spec = state.specs.get(parts[2]);
    if (!show || !spec) throw new DemoHttpError(404, "We couldn't find that show.");
    if (method === "GET") return { spec: { ...spec, image_url: show.image_url ?? "" } };
    if (method === "PUT") {
      const next = (body.spec ?? {}) as Record<string, unknown>;
      const title = String(next.title ?? "").trim();
      if (!title) throw new DemoHttpError(400, "title is required");
      if (next.schedule_time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(next.schedule_time))) {
        throw new DemoHttpError(400, "schedule_time must be HH:MM (24-hour)");
      }
      state.specs.set(show.id, { ...next, title });
      Object.assign(show, {
        title,
        description: String(next.tagline ?? show.description ?? ""),
        cadence: String(next.cadence ?? show.cadence),
        schedule_time: String(next.schedule_time ?? show.schedule_time),
        timezone: String(next.timezone ?? show.timezone),
      });
      return { show: { id: show.id, title } };
    }
  }
  if (method === "POST" && parts[1] === "shows" && parts[3] === "generate" && parts.length === 4) {
    const show = state.myShows.find((s) => s.id === parts[2]);
    if (!show) throw new DemoHttpError(404, "We couldn't find that show.");
    const active = [...state.runs.entries()].find(([, r]) => r.showId === show.id && r.status === "running");
    if (active) return { runId: active[0], already: true };
    if (state.episodesToday >= DEMO_EPISODE_LIMIT) {
      throw new DemoHttpError(429, `You've made today's ${DEMO_EPISODE_LIMIT} episodes. More tomorrow.`);
    }
    const runId = `demo-run-${state.runs.size + 1}`;
    state.runs.set(runId, { showId: show.id, status: "running", polls: 0, audioSteps: 0, episodeId: null });
    state.episodesToday++;
    show.latest_run = { id: runId, status: "running", episode_id: null, error: null, started_at: new Date(now).toISOString() };
    return { runId };
  }
  if (parts[1] === "runs" && parts.length >= 3) {
    const run = state.runs.get(parts[2]);
    if (!run) throw new DemoHttpError(404, "We couldn't find that run.");
    const show = state.myShows.find((s) => s.id === run.showId)!;
    if (method === "GET" && parts.length === 3) {
      if (run.status === "running" && !run.episodeId && ++run.polls >= 2) {
        run.status = "done";
        run.episodeId = `${run.showId}-ep-${parts[2]}`;
      }
      if (show.latest_run?.id === parts[2]) show.latest_run = { ...show.latest_run, status: run.status, episode_id: run.episodeId };
      return { status: run.status, error: null, episodeId: run.episodeId };
    }
    if (method === "POST" && parts[3] === "cancel") {
      if (run.status === "cancelled") return { status: "cancelled", cancelled: true };
      const pending = run.status === "running" || (run.status === "done" && run.audioSteps < 3);
      if (!pending) return { status: run.status, cancelled: false };
      run.status = "cancelled";
      state.episodesToday = Math.max(0, state.episodesToday - 1);
      if (show.latest_run?.id === parts[2]) show.latest_run = { ...show.latest_run, status: "cancelled", error: "Cancelled" };
      return { status: "cancelled", cancelled: true };
    }
  }
  if (method === "POST" && parts[1] === "episodes" && parts[3] === "audio") {
    const runId = String(body.runId ?? "");
    const run = state.runs.get(runId);
    if (!run || run.episodeId !== parts[2] || run.status === "cancelled") throw new DemoHttpError(409, "That draft could not be found.");
    run.audioSteps++;
    if (run.audioSteps < 3) return { runId, complete: false };
    const show = state.myShows.find((s) => s.id === run.showId)!;
    show.latest_episode = { id: parts[2], title: `${show.title}: your first episode`, published_at: new Date(now).toISOString(), audio_url: audioUri || null };
    return { runId, complete: true };
  }
  return undefined;
}

// --- Router ------------------------------------------------------------------

type Init = { method?: string; body?: unknown };

function parseBody(init: Init): Record<string, unknown> {
  if (typeof init.body !== "string") return {};
  try {
    return JSON.parse(init.body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Answers an API call the way the real server would, from in-memory data. */
export function demoRequest(path: string, init: Init = {}, now = Date.now()): unknown {
  const method = (init.method ?? "GET").toUpperCase();
  const url = new URL(path, "https://preview.neon.local");
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent); // ["api", ...]
  const route = `${method} /${parts.slice(1).join("/")}`;
  const body = parseBody(init);

  if (route === "GET /browse") {
    const shows = SHOWS.map(browseShow);
    return url.searchParams.get("rails") === "1" ? { shows, rails: rails() } : { shows };
  }
  if (method === "GET" && parts[1] === "browse" && parts.length === 3) {
    const found = SHOWS.find((s) => s.rss_token === parts[2]);
    if (!found) throw new DemoHttpError(404, "Show not found");
    const show = withArt(found);
    const { id, title, description, rss_token, image_url, is_official } = show;
    return { show: { id, title, description, rss_token, image_url: image_url || null, is_official }, episodes: episodesFor(show) };
  }
  if (route === "GET /following") {
    const episodes = SHOWS.filter((s) => state.following.has(s.id))
      .flatMap(episodesFor)
      .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
    return { episodes };
  }
  if (route === "GET /shows") {
    const shows: ShowSummary[] = SHOWS.map(withArt).map(({ id, title, description, rss_token, image_url, is_official }) => ({ id, title, description, rss_token, image_url, is_official }));
    return { shows };
  }
  if (route === "POST /subscriptions") {
    const id = String(body.show_id ?? "");
    if (!SHOWS.some((s) => s.id === id)) throw new DemoHttpError(404, "Show not found");
    state.following.add(id);
    return { ok: true };
  }
  if (method === "DELETE" && parts[1] === "subscriptions" && parts.length === 3) {
    state.following.delete(parts[2]);
    return { ok: true };
  }
  if (route === "GET /me") return { user: ME };
  if (route === "GET /billing/status") {
    return {
      enabled: false,
      productId: "neon_glow",
      accountId: "preview",
      plus: { active: false, source: null, expiresAt: null, autoRenewing: false },
      perks: { shows: 10, episodesPerDay: 20 },
    };
  }
  if (route === "POST /billing/play/verify") throw new DemoHttpError(400, "Purchases are off in preview mode.");
  if (route === "DELETE /me") throw new DemoHttpError(400, "Preview mode has no account to delete.");
  if (route === "POST /me/view-as" || route === "POST /me/push-token") return { ok: true };

  const creator = creatorRoute(method, parts, body, now);
  if (creator !== undefined) return creator;

  if (route === "GET /live/sessions") return { sessions: LIVE_SESSIONS };
  if (parts[1] === "live" && parts.length >= 3) {
    const session = liveSession(parts[2]);
    const action = parts[3];
    const isLive = session.status === "live";
    if (method === "GET" && !action) {
      const participants = isLive ? [...HOSTS, ...(state.joined ? [state.joined] : [])] : [];
      return { session, participants };
    }
    if (method === "GET" && action === "turns") {
      const after = Number(url.searchParams.get("after") ?? 0);
      const turns = isLive ? materialize(now) : [];
      return { turns: turns.filter((t) => t.seq > after) };
    }
    if (method === "POST" && action === "join") {
      if (!isLive) throw new DemoHttpError(409, "This show isn't live.");
      const name = String(body.display_name ?? "").trim().slice(0, 40) || "Listener";
      state.joined = { id: "demo-p-you", display_name: name, kind: "human", role: "listener", muted: false, away: false };
      return { participant: state.joined };
    }
    if (method === "POST" && action === "leave") {
      state.joined = null;
      return { ok: true };
    }
    if (method === "POST" && action === "heartbeat") {
      if (!state.joined) throw new DemoHttpError(404, "Not joined");
      return { ok: true, away_after_seconds: 60 };
    }
    if (method === "POST" && action === "turns") {
      if (!state.joined) throw new DemoHttpError(403, "Join first.");
      const kind = body.kind === "speech" ? "speech" : "chat";
      if (kind === "speech" && state.joined.role === "listener") throw new DemoHttpError(403, "Listeners can chat but not speak.");
      const text = String(body.text ?? "").trim();
      if (!text) throw new DemoHttpError(400, "Say something first.");
      const seq = materialize(now).length + 1;
      const me = state.joined;
      state.timeline.push({
        id: `demo-posted-${seq}`,
        seq,
        kind,
        text: text.slice(0, 4000),
        created_at: new Date(now).toISOString(),
        audio_status: "none",
        audio_url: null,
        participant: { id: me.id, display_name: me.display_name, kind: me.kind, role: me.role },
      });
      return { seq };
    }
  }

  throw new DemoHttpError(404, `Preview mode doesn't know ${route}`);
}
