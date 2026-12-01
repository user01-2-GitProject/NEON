import Link from "next/link";
import { sql } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface LiveSession {
  id: string;
  topic: string;
  status: string;
  created_at: string;
  ended_at: string | null;
  turn_count: number;
}

async function getLatestLiveSession(): Promise<LiveSession | null> {
  try {
    const sessions = (await sql`
      select ls.*, count(lt.id) as turn_count
      from live_sessions ls
      left join live_turns lt on lt.session_id = ls.id
      group by ls.id
      order by ls.created_at desc
      limit 1
    `) as LiveSession[];
    return sessions[0] || null;
  } catch {
    return null;
  }
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const pulseStyle = `
@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}
`;

export default async function LiveSessionCard() {
  const session = await getLatestLiveSession();

  const iconBgStyle: React.CSSProperties = {
    width: 56,
    height: 56,
    borderRadius: 12,
    background: session?.status === "active"
      ? "linear-gradient(135deg, #22c55e, #16a34a)"
      : "linear-gradient(135deg, #64748b, #475569)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 24,
    flexShrink: 0,
    animation: session?.status === "active" ? "pulse 2s infinite" : "none",
  };

  if (!session) {
    return (
      <Link
        href="/live"
        className="panel"
        style={{ textAlign: "center", textDecoration: "none", color: "inherit" }}
      >
        <div style={{ fontSize: 32, marginBottom: 8 }}>🎙️</div>
        <h3 style={{ margin: "0 0 8px" }}>No live sessions yet</h3>
        <p className="muted" style={{ margin: 0 }}>
          Start a broadcast at the <Link href="/live">Live Station</Link> to create your first session.
        </p>
        <style dangerouslySetInnerHTML={{ __html: pulseStyle }} />
      </Link>
    );
  }

  const isActive = session.status === "active";
  const turnText = session.turn_count === 1 ? "1 turn" : `${session.turn_count} turns`;

  return (
    <Link
      href="/live"
      className="panel"
      style={{ textDecoration: "none", color: "inherit" }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
        <div style={iconBgStyle} aria-hidden="true">
          🎙️
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Live Session</h3>
            <span
              className={`tag ${isActive ? "active" : ""}`}
              style={{ fontSize: 11, padding: "2px 8px" }}
            >
              {isActive ? "LIVE" : session.status}
            </span>
          </div>
          <p style={{ margin: "0 0 4px", fontWeight: 500, fontSize: 15 }}>{session.topic}</p>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Started {formatDate(session.created_at)} · {turnText}
            {session.ended_at ? ` · Ended ${formatDate(session.ended_at)}` : ""}
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
          <span className="muted" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
            {isActive ? "In progress" : "Completed"}
          </span>
          <span style={{ fontSize: 12, color: "var(--accent)" }}>→ Open Live Station</span>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{ __html: pulseStyle }} />
    </Link>
  );
}