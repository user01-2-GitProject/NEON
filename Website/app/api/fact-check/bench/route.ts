import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { viewForSession } from "@/lib/view-as-server";
import { resolveLlmConfig } from "@/lib/settings";
import { runCrew, crewModels, type CrewTrace } from "@/lib/council-runner";
import { airDateIn, checkDates } from "@/lib/date-check";
import { gradeScript } from "@/lib/fact-check";
import { sanitizeError } from "@/lib/errors";

export const runtime = "nodejs";
export const maxDuration = 300;

// Fact check test bench: run the crew on any script without saving or
// publishing anything. Site owner only, because every run costs model credit.
async function ownerOnly() {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Please sign in first." }, { status: 401 }) };
  const view = await viewForSession(session);
  if (view.role !== "owner") return { error: NextResponse.json({ error: "Only the site owner can use the test bench." }, { status: 403 }) };
  return { session };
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
    select e.title, e.script, s.timezone, r.started_at,
           concat_ws(E'\n\n', r.briefing_snapshot,
             (select string_agg('### ' || filename || E'\n' || content_md, E'\n\n' order by uploaded_at)
                from show_briefings where show_id = e.show_id and is_active = true)) as sources
    from episodes e join shows s on s.id = e.show_id
    left join lateral (select briefing_snapshot, started_at from runs where episode_id = e.id order by started_at desc limit 1) r on true
    where e.id = ${id} limit 1
  `) as { title: string; script: string | null; timezone: string; started_at: string | null; sources: string | null }[];
  const ep = rows[0];
  if (!ep) return NextResponse.json({ error: "We couldn't find that episode." }, { status: 404 });
  const air = airDateIn(ep.timezone, ep.started_at ? new Date(ep.started_at) : new Date());
  const iso = `${air.year}-${String(air.month).padStart(2, "0")}-${String(air.day).padStart(2, "0")}`;
  return NextResponse.json({ title: ep.title, script: ep.script || "", sources: ep.sources || "", air_date: iso, timezone: ep.timezone });
}

export async function POST(req: Request) {
  const gate = await ownerOnly();
  if (gate.error) return gate.error;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const script = typeof body?.script === "string" ? body.script.slice(0, 20_000) : "";
  const sources = typeof body?.sources === "string" ? body.sources.slice(0, 20_000) : "";
  if (!script.trim()) return NextResponse.json({ error: "Paste a script to check." }, { status: 400 });
  const airDate = airDateFrom(body?.air_date, body?.timezone);

  // Datekeeper only: instant, free, no key needed.
  if (body?.mode === "dates") {
    return NextResponse.json({ air_date: airDate.label, datekeeper: checkDates(script, airDate) });
  }

  const apiKey = (await resolveLlmConfig()).openRouterApiKey;
  if (!apiKey) return NextResponse.json({ error: "The fact check crew needs an OpenRouter key in Settings." }, { status: 503 });
  const trace: CrewTrace = { datekeeper: [], members: [], rebuttals: [] };
  const started = Date.now();
  try {
    const submission = await runCrew({
      script,
      briefing: sources,
      title: typeof body?.title === "string" ? body.title.slice(0, 200) : "",
      apiKey,
      airDate,
      trace,
    });
    return NextResponse.json({
      verdict: submission.verdict,
      grade: gradeScript(submission, []),
      upheld: submission.upheld,
      dismissed: submission.dismissed,
      trace,
      models: crewModels(),
      seconds: Math.round((Date.now() - started) / 100) / 10,
    });
  } catch (err) {
    const message = sanitizeError(err, "fact-check-bench");
    return NextResponse.json({ error: "The crew couldn't finish.", detail: String(message || ""), trace }, { status: 502 });
  }
}
