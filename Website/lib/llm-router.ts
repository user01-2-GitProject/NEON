// Sends each AI text job to OpenRouter or to Hermes (or any other server that
// speaks the OpenAI chat API, like Ollama or LM Studio behind a tunnel).
//
// Every job keeps building its OpenRouter request exactly as before and hands
// it to llmFetch(). When the owner has turned Hermes on for that job in
// Settings, llmFetch() rewrites the request for Hermes first. If Hermes is
// off, slow or broken, the same request goes to OpenRouter, so an episode
// never fails because the Rig is asleep.
//
// Requests that use OpenRouter-only features (the web search plugin) always
// go to OpenRouter.

import { getSettings, maskSecret } from "@/lib/settings";
import { recordCall } from "@/lib/cost-log";
import { openRouterSend } from "@/lib/openrouter-backup";
import { freeFetch, isFree, OPENROUTER_CHAT_URL } from "@/lib/free-models";
import { available as canSeal, open, seal } from "@/lib/provider-secrets";
import { writerModel } from "@/lib/free-models";
import { freeOnly } from "@/lib/resources";

export { OPENROUTER_CHAT_URL };

export const LLM_JOBS = ["writer", "helper", "factcheck", "council", "qa", "live", "reputation", "moderation"] as const;
export type LlmJob = (typeof LLM_JOBS)[number];

export const LLM_JOB_LABELS: Record<LlmJob, string> = {
  writer: "Episode scripts",
  helper: "Small helper jobs (tricky words, previews)",
  factcheck: "Fact-check panel",
  council: "Fact-check council",
  qa: "Script QA check",
  live: "NEON Live hosts",
  reputation: "Reputation manager (script quality gate)",
  moderation: "Content moderation (member shows and covers)",
};

export const HERMES_KEYS = {
  baseUrl: "hermes_base_url",
  apiKey: "hermes_api_key",
  accessId: "hermes_access_id",
  accessSecret: "hermes_access_secret",
  model: "hermes_model",
  timeoutS: "hermes_timeout_s",
} as const;
export const hermesJobKey = (job: LlmJob) => `llm_route:${job}`;
export const hermesJobModelKey = (job: LlmJob) => `hermes_model:${job}`;

export const DEFAULT_HERMES_TIMEOUT_S = 120;

export interface HermesRoute {
  url: string;
  apiKey: string;
  accessId: string | null;
  accessSecret: string | null;
  /** Model name to send to Hermes. Null keeps the job's own model name. */
  model: string | null;
  timeoutMs: number;
}

/** "https://x.example.com", ".../v1" or ".../v1/chat/completions" → the chat URL. Null if not https. */
export function hermesChatUrl(base: string | null | undefined): string | null {
  const raw = (base || "").trim().replace(/\/+$/, "");
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  // The key travels in a header, so never over plain http.
  if (u.protocol !== "https:" || u.username || u.password) return null;
  if (/\/chat\/completions$/.test(raw)) return raw;
  if (/\/v1$/.test(raw)) return `${raw}/chat/completions`;
  return `${raw}/v1/chat/completions`;
}

export async function sealHermesSecret(name: string, value: string) {
  return seal(name, value);
}

async function unseal(s: Record<string, string>, name: string): Promise<string | null> {
  const v = s[name];
  if (!v) return null;
  return open(name, v);
}

/** The Hermes route for a job, or null when the job stays on OpenRouter. */
export async function hermesRouteFrom(s: Record<string, string>, job: LlmJob): Promise<HermesRoute | null> {
  if (s[hermesJobKey(job)] !== "hermes") return null;
  const url = hermesChatUrl(s[HERMES_KEYS.baseUrl]);
  if (!url) return null;
  let apiKey: string | null;
  let accessSecret: string | null;
  try {
    apiKey = await unseal(s, HERMES_KEYS.apiKey);
    accessSecret = await unseal(s, HERMES_KEYS.accessSecret);
  } catch {
    // Server secret missing or changed: stay on OpenRouter.
    return null;
  }
  if (!apiKey) return null;
  const timeoutS = Number(s[HERMES_KEYS.timeoutS]);
  return {
    url,
    apiKey,
    accessId: s[HERMES_KEYS.accessId] || null,
    accessSecret,
    model: s[hermesJobModelKey(job)] || s[HERMES_KEYS.model] || null,
    timeoutMs: (Number.isFinite(timeoutS) && timeoutS >= 5 && timeoutS <= 600 ? timeoutS : DEFAULT_HERMES_TIMEOUT_S) * 1000,
  };
}

export async function resolveHermesRoute(job: LlmJob): Promise<HermesRoute | null> {
  try {
    return await hermesRouteFrom(await getSettings(), job);
  } catch {
    return null;
  }
}

/** The same chat request, reshaped for Hermes. Null when it must stay on OpenRouter. */
export function hermesInit(init: RequestInit, route: HermesRoute): RequestInit | null {
  if (typeof init.body !== "string") return null;
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(init.body);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  // Web search is an OpenRouter plugin; Hermes has no equivalent here.
  if (body.plugins) return null;
  delete body.provider;
  delete body.transforms;
  delete body.usage;
  if (route.model) body.model = route.model;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${route.apiKey}`,
    "Content-Type": "application/json",
  };
  if (route.accessId && route.accessSecret) {
    headers["CF-Access-Client-Id"] = route.accessId;
    headers["CF-Access-Client-Secret"] = route.accessSecret;
  }
  return { method: "POST", headers, body: JSON.stringify(body) };
}

export type Send = (url: string, init: RequestInit) => Promise<Response>;

export interface LlmFetchOptions {
  /** How to send (defaults to fetch). Pass fetchWithTimeout or a test fake here. */
  send?: Send;
  /** Per-try timeout for OpenRouter. Each try gets a fresh one. */
  timeoutMs?: number;
  /** Free models only: is this answer in the right shape? */
  usable?: (text: string) => boolean;
  /** Free models only: never ask another one instead. */
  only?: boolean;
  /** Skip the settings lookup (tests, or a caller that already has it). */
  route?: HermesRoute | null;
}

function withTimeout(init: RequestInit, ms: number | undefined): RequestInit {
  return ms ? { ...init, signal: AbortSignal.timeout(ms) } : init;
}

/** The request on a free model, whatever model it names. */
function freeJob(job: LlmJob, init: RequestInit, opts: LlmFetchOptions): Promise<Response> {
  const body = JSON.parse(String(init.body)) as Record<string, unknown>;
  const { plugins: _p, tools: _t, models: _m, ...rest } = body;
  const model = isFree(body.model) ? body.model : writerModel();
  return freeFetch(job, { ...init, body: JSON.stringify({ ...rest, model }) }, { send: opts.send, usable: opts.usable, only: opts.only });
}

function modelOf(init: RequestInit): unknown {
  try {
    return (JSON.parse(String(init.body)) as { model?: unknown }).model;
  } catch {
    return null;
  }
}

/**
 * Send one OpenRouter-shaped chat request for `job`. Tries Hermes first when
 * the owner routed this job there, and falls back to OpenRouter on any
 * failure (no answer, error status, timeout).
 */
export async function llmFetch(job: LlmJob, init: RequestInit, opts: LlmFetchOptions = {}): Promise<Response> {
  // A member's standard episode: free models only, and never Hermes, whose
  // models NEON can't see the price of.
  if (freeOnly()) return freeJob(job, init, opts);
  const send: Send = opts.send ?? ((u, i) => fetch(u, i));
  const route = opts.route !== undefined ? opts.route : await resolveHermesRoute(job);
  const viaHermes = route ? hermesInit(init, route) : null;
  if (route && viaHermes) {
    try {
      const res = await send(route.url, withTimeout(viaHermes, route.timeoutMs));
      if (res.ok) {
        await recordCall(job, viaHermes, res);
        return res;
      }
      console.warn(`[llm-router] Hermes answered ${res.status} for ${job}; using OpenRouter`);
    } catch (err) {
      console.warn(`[llm-router] Hermes failed for ${job}; using OpenRouter`, err instanceof Error ? err.name : "");
    }
  }
  // Live rooms keep their own list, with its own order and a paid backup.
  if (job !== "live" && job !== "moderation" && isFree(modelOf(init))) return freeFetch(job, init, { send: opts.send, usable: opts.usable, only: opts.only });
  const res = await openRouterSend(send)(OPENROUTER_CHAT_URL, withTimeout(init, opts.timeoutMs));
  await recordCall(job, init, res);
  return res;
}

// ---------- Settings view ----------

export interface HermesSettingsView {
  base_url: string;
  key_set: boolean;
  key_hint: string | null;
  access_id: string;
  access_secret_set: boolean;
  model: string;
  timeout_s: number;
  jobs: { id: LlmJob; label: string; on: boolean; model: string }[];
  can_save: boolean;
  url_ok: boolean;
}

export async function hermesSettingsView(): Promise<HermesSettingsView> {
  const s = await getSettings();
  let hint: string | null = null;
  try {
    hint = maskSecret(await unseal(s, HERMES_KEYS.apiKey));
  } catch {
    hint = s[HERMES_KEYS.apiKey] ? "locked" : null;
  }
  const t = Number(s[HERMES_KEYS.timeoutS]);
  return {
    base_url: s[HERMES_KEYS.baseUrl] || "",
    key_set: Boolean(s[HERMES_KEYS.apiKey]),
    key_hint: hint,
    access_id: s[HERMES_KEYS.accessId] || "",
    access_secret_set: Boolean(s[HERMES_KEYS.accessSecret]),
    model: s[HERMES_KEYS.model] || "",
    timeout_s: Number.isFinite(t) && t > 0 ? t : DEFAULT_HERMES_TIMEOUT_S,
    jobs: LLM_JOBS.map((id) => ({
      id,
      label: LLM_JOB_LABELS[id],
      on: s[hermesJobKey(id)] === "hermes",
      model: s[hermesJobModelKey(id)] || "",
    })),
    can_save: canSeal(),
    url_ok: Boolean(hermesChatUrl(s[HERMES_KEYS.baseUrl])),
  };
}

const clean = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);

/** Turn a Settings form post into app_settings updates. Throws a plain-English Error on bad input. */
export async function hermesSettingsUpdates(body: Record<string, unknown>): Promise<Record<string, string | null>> {
  const u: Record<string, string | null> = {};
  const base = clean(body.base_url, 500);
  if (base !== undefined) {
    if (base && !hermesChatUrl(base)) {
      throw new Error("The Hermes address must start with https:// (for example https://hermes.yourdomain.com).");
    }
    u[HERMES_KEYS.baseUrl] = base || null;
  }
  for (const [field, key] of [["api_key", HERMES_KEYS.apiKey], ["access_secret", HERMES_KEYS.accessSecret]] as const) {
    if (body[`clear_${field}`] === true) u[key] = null;
    else {
      const v = clean(body[field], 2000);
      if (v) {
        if (!canSeal()) throw new Error("Keys can't be saved yet: the server's LIVE_KEY_SECRET isn't set.");
        u[key] = await sealHermesSecret(key, v);
      }
    }
  }
  const accessId = clean(body.access_id, 200);
  if (accessId !== undefined) u[HERMES_KEYS.accessId] = accessId || null;
  const model = clean(body.model, 200);
  if (model !== undefined) u[HERMES_KEYS.model] = model || null;
  if (body.timeout_s !== undefined) {
    const t = Math.round(Number(body.timeout_s));
    if (!Number.isFinite(t) || t < 5 || t > 600) throw new Error("Wait time must be between 5 and 600 seconds.");
    u[HERMES_KEYS.timeoutS] = String(t);
  }
  if (Array.isArray(body.jobs)) {
    for (const j of body.jobs as { id?: unknown; on?: unknown; model?: unknown }[]) {
      if (!j || !(LLM_JOBS as readonly string[]).includes(String(j.id))) continue;
      const id = j.id as LlmJob;
      if (typeof j.on === "boolean") u[hermesJobKey(id)] = j.on ? "hermes" : null;
      const m = clean(j.model, 200);
      if (m !== undefined) u[hermesJobModelKey(id)] = m || null;
    }
  }
  return u;
}
