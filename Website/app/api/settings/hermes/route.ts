import { ownerId } from "@/lib/token-owner";
import { auth } from "@/auth";
import { viewingAsOwner } from "@/lib/view-as-server";
import { getSettings, setSettings } from "@/lib/settings";
import {
  hermesInit,
  hermesRouteFrom,
  hermesSettingsUpdates,
  hermesSettingsView,
  hermesJobKey,
} from "@/lib/llm-router";

export const runtime = "nodejs";

// Owner-only, like the LIVE provider settings: Hermes keys never leave the
// server, the view only says whether they are set.
async function admin() {
  return Boolean(await ownerId()) && (await viewingAsOwner(await auth()));
}
const headers = { "Cache-Control": "private, no-store" };
const denied = () => Response.json({ error: "You don't have permission to do that." }, { status: 403 });

function sameSite(req: Request) {
  return req.headers.get("sec-fetch-site") !== "cross-site";
}

export async function GET() {
  if (!(await admin())) return denied();
  return Response.json(await hermesSettingsView(), { headers });
}

export async function PUT(req: Request) {
  if (!(await admin()) || !sameSite(req)) return denied();
  const text = await req.text();
  if (text.length > 16000) return Response.json({ error: "That's too much text." }, { status: 413 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "That didn't come through right. Try again." }, { status: 400 });
  }
  try {
    await setSettings(await hermesSettingsUpdates(body));
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't save." }, { status: 422 });
  }
  return Response.json(await hermesSettingsView(), { headers });
}

// "Test Hermes": one tiny request, straight to Hermes with no OpenRouter
// fallback, so the owner sees exactly what's wrong.
export async function POST(req: Request) {
  if (!(await admin()) || !sameSite(req)) return denied();
  const s = await getSettings();
  const route = await hermesRouteFrom({ ...s, [hermesJobKey("helper")]: "hermes" }, "helper");
  if (!route) {
    return Response.json({ ok: false, message: "Add the Hermes address (https://…) and key first, then save." }, { headers });
  }
  const init = hermesInit({
    method: "POST",
    body: JSON.stringify({
      model: route.model || "hermes-agent",
      max_tokens: 20,
      messages: [{ role: "user", content: "Reply with the single word OK." }],
    }),
  }, route)!;
  const started = Date.now();
  try {
    const res = await fetch(route.url, { ...init, signal: AbortSignal.timeout(Math.min(route.timeoutMs, 60_000)) });
    const ms = Date.now() - started;
    if (!res.ok) {
      const hint =
        res.status === 401 ? "Hermes says the key is wrong."
        : res.status === 403 ? "Blocked before Hermes: check the Cloudflare Access ID and secret."
        : res.status === 404 ? "Nothing there: check the address, and that the API server is turned on in Hermes."
        : res.status >= 500 ? "Hermes or the tunnel had an error. Is the Rig on and `hermes gateway` running?"
        : `Hermes answered with error ${res.status}.`;
      return Response.json({ ok: false, message: hint }, { headers });
    }
    const data = (await res.json().catch(() => null)) as { model?: string; choices?: { message?: { content?: string } }[] } | null;
    const reply = data?.choices?.[0]?.message?.content?.trim().slice(0, 80) || "";
    return Response.json({ ok: true, message: `Hermes answered in ${(ms / 1000).toFixed(1)}s${reply ? `: "${reply}"` : ""}.`, model: data?.model ?? null }, { headers });
  } catch (err) {
    const timeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return Response.json({
      ok: false,
      message: timeout ? "Hermes didn't answer in time. Is the Rig awake?" : "Couldn't reach Hermes. Check the address and that the tunnel is running.",
    }, { headers });
  }
}
