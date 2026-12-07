// NEON Secret Drop. Paste a key, pick where it goes (or let the page guess), save.
// Write-only: the Worker never returns, logs or keeps a value.
import { checkAccess, type AccessEnv } from "./access";
import { CATALOG, DESTINATION_LABELS, nameAllowedFor, type DestinationKind } from "./catalog";
import { putSecret, listNames, DestinationError, type DestEnv } from "./destinations";
import { PAGE_HTML, PAGE_JS } from "./page";

export type Env = AccessEnv & DestEnv;

const MAX_VALUE_BYTES = 48 * 1024; // GitHub's limit; Workers allow less, Cloudflare says so if exceeded.
const DESTS: DestinationKind[] = ["github", "site", "self"];

const BASE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
};

function respond(body: string, status: number, type: string): Response {
  return new Response(body, { status, headers: { ...BASE_HEADERS, "Content-Type": type } });
}
const json = (data: unknown, status = 200) => respond(JSON.stringify(data), status, "application/json");

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    const who = await checkAccess(request, env);
    if (!who.ok) return respond(`Locked: ${who.reason}.`, 403, "text/plain; charset=utf-8");

    if (request.method === "GET" && url.pathname === "/") return respond(PAGE_HTML, 200, "text/html; charset=utf-8");
    if (request.method === "GET" && url.pathname === "/app.js") return respond(PAGE_JS, 200, "text/javascript; charset=utf-8");

    if (request.method === "GET" && url.pathname === "/api/status") {
      return json({ email: who.email, catalog: CATALOG.map(({ detect, ...s }) => ({ ...s, detect: detect?.source })), labels: DESTINATION_LABELS, set: await listNames(env) });
    }

    if (request.method === "POST" && url.pathname === "/api/secret") {
      // Same-origin JSON only. A cross-site form or fetch can't pass both checks.
      if (request.headers.get("Origin") !== url.origin) return json({ error: "Wrong origin" }, 403);
      if (!(request.headers.get("Content-Type") || "").startsWith("application/json")) return json({ error: "JSON only" }, 415);

      let body: { dest?: unknown; name?: unknown; value?: unknown };
      try {
        body = await request.json();
      } catch {
        return json({ error: "Bad request" }, 400);
      }
      const dest = body.dest as DestinationKind;
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const value = typeof body.value === "string" ? body.value.trim() : "";

      if (!DESTS.includes(dest)) return json({ error: "Unknown destination" }, 400);
      if (!nameAllowedFor(name, dest)) return json({ error: "Name must be UPPER_SNAKE_CASE (and GitHub won't take GITHUB_ names)" }, 400);
      if (!value) return json({ error: "Nothing pasted" }, 400);
      if (new TextEncoder().encode(value).length > MAX_VALUE_BYTES) return json({ error: "Value is too large" }, 400);

      try {
        await putSecret(dest, name, value, env);
      } catch (e) {
        const msg = e instanceof DestinationError ? e.message : "Saving failed";
        return json({ error: msg }, 502);
      }
      return json({ ok: true, name, dest: DESTINATION_LABELS[dest] });
    }

    return respond("Not found", 404, "text/plain; charset=utf-8");
  },
};
