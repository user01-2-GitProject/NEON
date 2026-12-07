// Writes a secret to where it lives. Values are passed straight through and
// never logged, stored or returned. Errors carry the HTTP status only.
import type { DestinationKind } from "./catalog";
import { sealedBox, toBase64, fromBase64 } from "./sealedbox";

export interface DestEnv {
  GITHUB_TOKEN: string;
  CF_API_TOKEN: string;
  GITHUB_REPO: string;
  CF_ACCOUNT_ID: string;
  SITE_WORKER: string;
  SELF_WORKER: string;
}

export class DestinationError extends Error {}

const GH = "https://api.github.com";
const CF = "https://api.cloudflare.com/client/v4";

function ghHeaders(env: DestEnv): HeadersInit {
  return {
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "neon-secret-drop",
  };
}

function cfHeaders(env: DestEnv): HeadersInit {
  return { Authorization: `Bearer ${env.CF_API_TOKEN}`, "Content-Type": "application/json" };
}

function workerFor(dest: DestinationKind, env: DestEnv): string {
  return dest === "self" ? env.SELF_WORKER : env.SITE_WORKER;
}

export async function putSecret(dest: DestinationKind, name: string, value: string, env: DestEnv): Promise<void> {
  if (dest === "github") return putGithubSecret(name, value, env);
  return putWorkerSecret(workerFor(dest, env), name, value, env);
}

async function putGithubSecret(name: string, value: string, env: DestEnv): Promise<void> {
  if (!env.GITHUB_TOKEN) throw new DestinationError("The vault has no GITHUB_TOKEN yet");
  const keyRes = await fetch(`${GH}/repos/${env.GITHUB_REPO}/actions/secrets/public-key`, { headers: ghHeaders(env) });
  if (!keyRes.ok) throw new DestinationError(`GitHub refused the key lookup (HTTP ${keyRes.status})`);
  const key = (await keyRes.json()) as { key_id: string; key: string };
  const sealed = sealedBox(new TextEncoder().encode(value), fromBase64(key.key));
  const res = await fetch(`${GH}/repos/${env.GITHUB_REPO}/actions/secrets/${name}`, {
    method: "PUT",
    headers: { ...ghHeaders(env), "Content-Type": "application/json" },
    body: JSON.stringify({ encrypted_value: toBase64(sealed), key_id: key.key_id }),
  });
  if (!res.ok) throw new DestinationError(`GitHub refused the secret (HTTP ${res.status})`);
}

async function putWorkerSecret(script: string, name: string, value: string, env: DestEnv): Promise<void> {
  if (!env.CF_API_TOKEN) throw new DestinationError("The vault has no CF_API_TOKEN yet");
  const res = await fetch(`${CF}/accounts/${env.CF_ACCOUNT_ID}/workers/scripts/${script}/secrets`, {
    method: "PUT",
    headers: cfHeaders(env),
    body: JSON.stringify({ name, text: value, type: "secret_text" }),
  });
  if (!res.ok) throw new DestinationError(`Cloudflare refused the secret for ${script} (HTTP ${res.status})`);
}

/** Names already set in each destination (names only, never values). */
export async function listNames(env: DestEnv): Promise<Record<DestinationKind, string[] | null>> {
  const [github, site, self] = await Promise.all([
    listGithub(env).catch(() => null),
    listWorker(env.SITE_WORKER, env).catch(() => null),
    listWorker(env.SELF_WORKER, env).catch(() => null),
  ]);
  return { github, site, self };
}

async function listGithub(env: DestEnv): Promise<string[] | null> {
  if (!env.GITHUB_TOKEN) return null;
  const res = await fetch(`${GH}/repos/${env.GITHUB_REPO}/actions/secrets?per_page=100`, { headers: ghHeaders(env) });
  if (!res.ok) return null;
  const body = (await res.json()) as { secrets: { name: string }[] };
  return body.secrets.map((s) => s.name);
}

async function listWorker(script: string, env: DestEnv): Promise<string[] | null> {
  if (!env.CF_API_TOKEN) return null;
  const res = await fetch(`${CF}/accounts/${env.CF_ACCOUNT_ID}/workers/scripts/${script}/secrets`, { headers: cfHeaders(env) });
  if (!res.ok) return null;
  const body = (await res.json()) as { result: { name: string }[] };
  return body.result.map((s) => s.name);
}
