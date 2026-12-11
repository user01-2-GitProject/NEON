// Sign-in calls to the NEON backend. Kept free of React so it's easy to test.
import * as Crypto from "expo-crypto";

export type SignedIn = { token: string; email: string; role: string };

const toBase64Url = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/** PKCE pair for browser sign-in: the verifier never leaves the app. */
export async function createPkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = toBase64Url(bytesToBase64(await Crypto.getRandomBytesAsync(32)));
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  return { verifier, challenge: toBase64Url(digest) };
}

export function browserSignInUrl(apiUrl: string, redirect: string, challenge: string): string {
  return `${apiUrl}/mobile-connect?redirect=${encodeURIComponent(redirect)}&challenge=${encodeURIComponent(challenge)}`;
}

/** The one-time code /mobile-connect hands back on the deep link, if any. */
export function codeFromRedirect(url: string): string | null {
  const match = /[?&]code=(nac_[0-9a-f]{64})(?:&|#|$)/i.exec(url);
  return match ? match[1] : null;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function post(apiUrl: string, path: string, body: unknown, headers: Record<string, string> = {}) {
  let res: Response;
  try {
    res = await fetch(`${apiUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach NEON. Check your connection and try again.");
  }
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : `Sign-in failed (${res.status})`);
  return json ?? {};
}

function signedIn(json: Record<string, unknown>): SignedIn {
  if (typeof json.token !== "string" || !/^npt_[0-9a-f]{64}$/i.test(json.token)) throw new Error("Sign-in returned an invalid token");
  return { token: json.token, email: String(json.email ?? ""), role: String(json.role ?? "member") };
}

export async function exchangeBrowserCode(apiUrl: string, code: string, verifier: string): Promise<SignedIn> {
  return signedIn(await post(apiUrl, "/api/auth/mobile/exchange", { code, verifier }));
}

export async function exchangeGoogleIdToken(apiUrl: string, idToken: string): Promise<SignedIn> {
  return signedIn(await post(apiUrl, "/api/auth/mobile", { id_token: idToken }));
}

export async function requestEmailCode(apiUrl: string, email: string): Promise<void> {
  await post(apiUrl, "/api/auth/email/start", { email: email.trim() });
}

export async function verifyEmailCode(apiUrl: string, email: string, code: string): Promise<SignedIn> {
  return signedIn(await post(apiUrl, "/api/auth/email/verify", { email: email.trim(), code: code.trim() }));
}

/** Best effort: revoke the token on the server. Sign-out still clears it locally if this fails. */
export async function revokeToken(apiUrl: string, token: string): Promise<void> {
  try {
    await fetch(`${apiUrl}/api/auth/mobile/signout`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  } catch {
    // offline: the token stays valid server-side until revoked from Settings > Devices on the website
  }
}
