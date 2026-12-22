import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { headers } from "next/headers";
import { currentCaller } from "@/lib/current-user";
import { runsShows } from "@/lib/auth";
import { resolveLlmConfig } from "@/lib/settings";
import { runCrew, crewModels, type CrewTrace } from "@/lib/council-runner";
import { airDateIn, checkDates } from "@/lib/date-check";
import { gradeScript } from "@/lib/fact-check";
import { generateScript } from "@/lib/claude";
import { isCurrentShow } from "@/lib/research";
import { sanitizeError } from "@/lib/errors";

export const runtime = "nodejs";
export const maxDuration = 300;

// Fact check test bench: run the crew on any script without saving or
// publishing anything. Site owner only, because every run costs model credit.
async function ownerOnly() {
  // Owner or staff, by browser session or by key (Rockefeller works by key).
  const caller = await currentCaller({ session: await auth(), authHeader: (await headers()).get("authorization"), db: sql });
  if (!caller) return { error: NextResponse.json({ error: "Please sign in first." }, { status: 401 }) };
  if (!runsShows(caller)) return { error: NextResponse.json({ error: "Only the site owner or staff can use the test bench." }, { status: 403 }) };
  return { caller };
}

// An OpenRouter slug like "nvidia/nemotron-3.5-super-vl:free", or null.
const slug = (v: unknown) => (typeof v === "string" && /^[\w.-]+\/[\w.:-]+$/.test(v) ? v : null);

/** Crew models from the request, each falling back to the live crew's. */
function modelsFrom(v: unknown) {
  const live = crewModels();
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { quickdraw: slug(o.quickdraw) ?? live.quickdraw, scholar: slug(o.scholar) ?? live.scholar, lead: slug(o.lead) ?? live.lead };
}

/** Air date from "YYYY-MM-DD" (noon UTC keeps the day in any US zone), else now. */
function airDateFrom(value: unknown, timezone: unknown) {
  const tz = typeof timezone === "string" && timezone ? timezone : "America/New_York";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return airDateIn("UTC", new Date(`${value}T12:00:00Z`));
  }
  return airDateIn(tz);
}

// Load one of the site's episodes into the bench.
export async function GET(req: Request) {
  const gate = await ownerOnly();
  if (gate.error) return gate.error;
  const id = new URL(req.url).searchParams.get("episode") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Paste an episode id." }, { status: 400 });
  const rows = (await sql`
    select e.title, e.script, s.timezone, coalesce(e.scheduled_for, r.started_at) as air_time,
           r.briefing_snapshot as sources
    from episodes e join shows s on s.id = e.show_id
    left join runs r on r.id = (
      select id from runs where episode_id = e.id order by started_at desc, id desc limit 1
    )
    where e.id = ${id} limit 1
  `) as { title: string; script: string | null; timezone: string; air_time: string | null; sources: string | null }[];
  const ep = rows[0];
  if (!ep) return NextResponse.json({ error: "We couldn't find that episode." }, { status: 404 });
  const air = airDateIn(ep.timezone, ep.air_time ? new Date(ep.air_time) : new Date());
  const iso = `${air.year}-${String(air.month).padStart(2, "0")}-${String(air.day).padStart(2, "0")}`;
  return NextResponse.json({ title: ep.title, script: ep.script || "", sources: ep.sources || "", air_date: iso, timezone: ep.timezone });
}

export async function POST(req: Request) {
  const gate = await ownerOnly();
  if (gate.error) return gate.error;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;

  // Bake-off: rewrite one of the site's episodes from its saved sources with
  // another model. Nothing is saved.
  if (body?.mode === "write") {
    const id = typeof body.episode === "string" ? body.episode : "";
    const model = slug(body.model);
    if (!/^[0-9a-f-]{36}$/i.test(id) || !model) return NextResponse.json({ error: "Send an episode id and a model." }, { status: 400 });
    const rows = (await sql`
      select s.title, s.description, s.target_minutes, s.style_guide, s.hosts, s.timezone,
             coalesce(e.scheduled_for, r.started_at) as air_time, r.briefing_snapshot as sources
      from episodes e join shows s on s.id = e.show_id
      left join runs r on r.id = (select id from runs where episode_id = e.id order by started_at desc, id desc limit 1)
      where e.id = ${id} limit 1
    `) as { title: string; description: string | null; target_minutes: number; style_guide: string | null; hosts: unknown; timezone: string; air_time: string | null; sources: string | null }[];
    const ep = rows[0];
    if (!ep?.sources) return NextResponse.json({ error: "That episode has no saved sources." }, { status: 404 });
    const air = airDateIn(ep.timezone, ep.air_time ? new Date(ep.air_time) : new Date());
    const day = `${air.year}-${String(air.month).padStart(2, "0")}-${String(air.day).padStart(2, "0")}`;
    const started = Date.now();
    try {
      const out = await generateScript({
        showTitle: ep.title,
        showDescription: ep.description || "",
        targetMinutes: ep.target_minutes,
        styleGuide: ep.style_guide || undefined,
        briefings: [{ filename: "sources.md", content_md: ep.sources }],
        hosts: Array.isArray(ep.hosts) ? ep.hosts : typeof ep.hosts === "string" ? (() => { try { return JSON.parse(ep.hosts as string); } catch { return undefined; } })() : undefined,
        today: day,
        timezone: ep.timezone,
        currentShow: isCurrentShow(ep.style_guide),
        freshFacts: true,
        lookedUp: ep.sources.includes("looked-up-"),
        model,
      });
      return NextResponse.json({ script: out.result.script, sources: ep.sources, air_date: day, timezone: ep.timezone, model: out.model, input_tokens: out.inputTokens, output_tokens: out.outputTokens, seconds: Math.round((Date.now() - started) / 100) / 10 });
    } catch (err) {
      return NextResponse.json({ error: "The writer couldn't finish.", detail: String(sanitizeError(err, "bench-write") || "") }, { status: 502 });
    }
  }
  const script = typeof body?.script === "string" ? body.script : "";
  const sources = typeof body?.sources === "string" ? body.sources : "";
  if (!script.trim()) return NextResponse.json({ error: "Paste a script to check." }, { status: 400 });
  const airDate = airDateFrom(body?.air_date, body?.timezone);

  // Datekeeper only: instant, free, no key needed.
  if (body?.mode === "dates") {
    return NextResponse.json({ air_date: airDate.label, datekeeper: checkDates(script, airDate) });
  }

  const apiKey = (await resolveLlmConfig()).openRouterApiKey;
  if (!apiKey) return NextResponse.json({ error: "The fact check crew needs an OpenRouter key in Settings." }, { status: 503 });
  const trace: CrewTrace = { datekeeper: [], members: [], rebuttals: [] };
  const models = modelsFrom(body?.models);
  const started = Date.now();
  try {
    const submission = await runCrew({
      script,
      briefing: sources,
      title: typeof body?.title === "string" ? body.title.slice(0, 200) : "",
      apiKey,
      airDate,
      trace,
      independentLookup: true,
      models,
    });
    return NextResponse.json({
      verdict: submission.verdict,
      grade: gradeScript(submission, []),
      upheld: submission.upheld,
      dismissed: submission.dismissed,
      trace,
      models,
      seconds: Math.round((Date.now() - started) / 100) / 10,
    });
  } catch (err) {
    const message = sanitizeError(err, "fact-check-bench");
    return NextResponse.json({ error: "The crew couldn't finish.", detail: String(message || ""), trace }, { status: 502 });
  }
}
