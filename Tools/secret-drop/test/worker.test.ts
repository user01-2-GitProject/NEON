import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import sodium from "libsodium-wrappers";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import worker, { type Env } from "../src/index";
import { guess } from "../src/catalog";

const TEAM = "neon.cloudflareaccess.com";
const AUD = "aud-123";
const ORIGIN = "https://vault.example.com";
const SECRET = "sk-ant-super-secret-value";

let privateKey: CryptoKey;
let jwk: Record<string, unknown>;
let gh: { publicKey: Uint8Array; privateKey: Uint8Array };

beforeAll(async () => {
  await sodium.ready;
  gh = sodium.crypto_box_keypair();
  const kp = await generateKeyPair("RS256");
  privateKey = kp.privateKey as CryptoKey;
  jwk = { ...(await exportJWK(kp.publicKey)), kid: "k1", alg: "RS256" };
});

function env(over: Partial<Env> = {}): Env {
  return {
    ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ALLOWED_EMAILS: "owner@example.com",
    GITHUB_TOKEN: "ghp", CF_API_TOKEN: "cft", GITHUB_REPO: "o/r", CF_ACCOUNT_ID: "acct",
    SITE_WORKER: "neon-website", SELF_WORKER: "neon-secret-drop", ...over,
  };
}

async function token(email = "owner@example.com", aud = AUD, iss = `https://${TEAM}`) {
  return new SignJWT({ email }).setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime("5m").sign(privateKey);
}

type Call = { url: string; init?: RequestInit };
let calls: Call[];
let ghSecret: { encrypted_value: string; key_id: string } | null;

beforeEach(() => {
  calls = [];
  ghSecret = null;
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, init });
    if (url.endsWith("/cdn-cgi/access/certs")) return Response.json({ keys: [jwk] });
    if (url.endsWith("/actions/secrets/public-key")) return Response.json({ key_id: "kid9", key: Buffer.from(gh.publicKey).toString("base64") });
    if (url.includes("/actions/secrets/") && init?.method === "PUT") { ghSecret = JSON.parse(String(init.body)); return new Response(null, { status: 201 }); }
    if (url.includes("/actions/secrets")) return Response.json({ secrets: [{ name: "CLOUDFLARE_API_TOKEN" }] });
    if (url.includes("/workers/scripts/") && init?.method === "PUT") return Response.json({ success: true });
    if (url.includes("/workers/scripts/")) return Response.json({ result: [{ name: "AUTH_SECRET" }] });
    return new Response("unexpected", { status: 500 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

async function call(path: string, opts: { method?: string; jwt?: string | null; body?: unknown; origin?: string | null; e?: Env } = {}) {
  const headers = new Headers();
  const jwt = opts.jwt === undefined ? await token() : opts.jwt;
  if (jwt) headers.set("Cf-Access-Jwt-Assertion", jwt);
  if (opts.body !== undefined) headers.set("Content-Type", "application/json");
  const origin = opts.origin === undefined ? ORIGIN : opts.origin;
  if (origin) headers.set("Origin", origin);
  const req = new Request(ORIGIN + path, { method: opts.method || "GET", headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  return worker.fetch(req, opts.e || env());
}

describe("lock", () => {
  it("refuses everything when Access isn't configured", async () => {
    const r = await call("/", { e: env({ ACCESS_AUD: "" }) });
    expect(r.status).toBe(403);
  });
  it("refuses without an Access token", async () => {
    expect((await call("/", { jwt: null })).status).toBe(403);
  });
  it("refuses a token for another app", async () => {
    expect((await call("/", { jwt: await token("owner@example.com", "other-aud") })).status).toBe(403);
  });
  it("refuses a token from another issuer", async () => {
    expect((await call("/", { jwt: await token("owner@example.com", AUD, "https://evil.cloudflareaccess.com") })).status).toBe(403);
  });
  it("refuses someone not on the allow list", async () => {
    expect((await call("/", { jwt: await token("stranger@example.com") })).status).toBe(403);
  });
  it("lets the owner in, with strict headers", async () => {
    const r = await call("/");
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(r.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
    expect(await r.text()).toContain("NEON Secret Drop");
  });
});

describe("status", () => {
  it("lists names that are already set, never values", async () => {
    const body = await (await call("/api/status")).json() as any;
    expect(body.set.github).toEqual(["CLOUDFLARE_API_TOKEN"]);
    expect(body.set.site).toEqual(["AUTH_SECRET"]);
    expect(body.email).toBe("owner@example.com");
  });
});

describe("saving", () => {
  it("seals a GitHub secret so only GitHub can open it", async () => {
    const r = await call("/api/secret", { method: "POST", body: { dest: "github", name: "CLOUDFLARE_API_TOKEN", value: `  ${SECRET}\n` } });
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(text).not.toContain(SECRET);
    expect(ghSecret!.key_id).toBe("kid9");
    const opened = sodium.crypto_box_seal_open(Buffer.from(ghSecret!.encrypted_value, "base64"), gh.publicKey, gh.privateKey);
    expect(new TextDecoder().decode(opened)).toBe(SECRET); // trimmed
    const put = calls.find((c) => c.init?.method === "PUT")!;
    expect(put.url).toBe("https://api.github.com/repos/o/r/actions/secrets/CLOUDFLARE_API_TOKEN");
    expect(String(put.init!.body)).not.toContain(SECRET);
  });

  it("writes a Worker secret to the site Worker", async () => {
    const r = await call("/api/secret", { method: "POST", body: { dest: "site", name: "ANTHROPIC_API_KEY", value: SECRET } });
    expect(r.status).toBe(200);
    expect(await r.text()).not.toContain(SECRET);
    const put = calls.find((c) => c.init?.method === "PUT")!;
    expect(put.url).toBe("https://api.cloudflare.com/client/v4/accounts/acct/workers/scripts/neon-website/secrets");
    expect(JSON.parse(String(put.init!.body))).toEqual({ name: "ANTHROPIC_API_KEY", text: SECRET, type: "secret_text" });
  });

  it("can rotate its own tokens", async () => {
    await call("/api/secret", { method: "POST", body: { dest: "self", name: "GITHUB_TOKEN", value: "github_pat_x" } });
    expect(calls.find((c) => c.init?.method === "PUT")!.url).toContain("/workers/scripts/neon-secret-drop/secrets");
  });

  it("refuses cross-site posts", async () => {
    const r = await call("/api/secret", { method: "POST", origin: "https://evil.example", body: { dest: "site", name: "X", value: "v" } });
    expect(r.status).toBe(403);
    expect(calls.some((c) => c.init?.method === "PUT")).toBe(false);
  });

  it("refuses posts with no Origin", async () => {
    expect((await call("/api/secret", { method: "POST", origin: null, body: { dest: "site", name: "X", value: "v" } })).status).toBe(403);
  });

  it("refuses bad names and destinations", async () => {
    for (const b of [
      { dest: "site", name: "lower", value: "v" },
      { dest: "site", name: "A/../B", value: "v" },
      { dest: "github", name: "GITHUB_TOKEN", value: "v" },
      { dest: "elsewhere", name: "X", value: "v" },
      { dest: "site", name: "X", value: "   " },
    ]) expect((await call("/api/secret", { method: "POST", body: b })).status).toBe(400);
    expect(calls.some((c) => c.init?.method === "PUT")).toBe(false);
  });

  it("reports a refused write without echoing the value", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/cdn-cgi/access/certs")) return Response.json({ keys: [jwk] });
      return new Response("nope " + (init?.body ?? ""), { status: 403 });
    }));
    const r = await call("/api/secret", { method: "POST", body: { dest: "site", name: "ANTHROPIC_API_KEY", value: SECRET } });
    expect(r.status).toBe(502);
    const t = await r.text();
    expect(t).toContain("HTTP 403");
    expect(t).not.toContain(SECRET);
  });
});

describe("guess", () => {
  it.each([
    ["sk-ant-api03-abc", "ANTHROPIC_API_KEY"],
    ["sk-proj-abcdefghijklmnopqrstuvwxyz", "OPENAI_API_KEY"],
    ["GOCSPX-abc", "GOOGLE_CLIENT_SECRET"],
    ["123-abc.apps.googleusercontent.com", "GOOGLE_CLIENT_ID"],
    ["github_pat_11ABC", "GITHUB_TOKEN"],
  ])("%s -> %s", (v, name) => expect(guess(v)?.name).toBe(name));
  it("doesn't guess random strings", () => expect(guess("hello")).toBeUndefined());
  // Main and backup OpenRouter keys look alike, so neither is picked for you.
  it("never guesses an OpenRouter key", () => expect(guess("sk-or-v1-abc")).toBeUndefined());
});
