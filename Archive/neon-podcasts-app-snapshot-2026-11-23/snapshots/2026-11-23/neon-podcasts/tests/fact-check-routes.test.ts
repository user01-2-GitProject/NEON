import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { sql } = vi.hoisted(() => ({ sql: vi.fn() }));
vi.mock("@/lib/db", () => ({ sql, getSql: () => sql }));

import { POST } from "@/app/api/episodes/[id]/fact-check/route";
import { GET } from "@/app/api/council/pending/route";

const showId = "123e4567-e89b-42d3-a456-426614174000";
const episodeId = "123e4567-e89b-42d3-a456-426614174001";
const token = `npt_${"a".repeat(43)}`;
const auth = { authorization: `Bearer ${token}` };
const initial = { automatic: null, agent_notes: [], verdict: null, grade: null };

beforeEach(() => {
  sql.mockReset().mockImplementation(async (strings: TemplateStringsArray) => {
    const query = strings.join(" ");
    if (query.includes("select show_id from agent_tokens")) return [{ show_id: showId }];
    if (query.includes("s.title as show_title")) return [{ run_id: "run-id", fact_check: initial, show_title: "News" }];
    if (query.includes("select e.id as episode_id")) return [{ episode_id: episodeId, run_id: "run-id", script: "Script", briefing_snapshot: "Briefing" }];
    return [];
  });
});

describe("fact-check council routes", () => {
  it("stores only the token hash and rejects unauthenticated posts", async () => {
    const response = await POST(new Request("http://local", { method: "POST", body: JSON.stringify({ model: "codex", notes: [] }) }), { params: Promise.resolve({ id: episodeId }) });
    expect(response.status).toBe(401);
    expect(sql).not.toHaveBeenCalled();

    const pending = new NextRequest("http://local/api/council/pending", { headers: auth });
    await GET(pending);
    const values = sql.mock.calls[0].slice(1);
    expect(values).toContain(createHash("sha256").update(token).digest("hex"));
    expect(values).not.toContain(token);
  });

  it("rejects invalid or oversized notes before looking up an episode", async () => {
    const response = await POST(new Request("http://local", {
      method: "POST", headers: auth,
      body: JSON.stringify({ model: "codex", notes: Array.from({ length: 9 }, () => ({ kind: "error", message: "x" })) }),
    }), { params: Promise.resolve({ id: episodeId }) });
    expect(response.status).toBe(400);
    expect(sql).toHaveBeenCalledTimes(1);
  });

  it("scopes pending episodes to the token's shows and saves valid votes", async () => {
    const response = await POST(new Request("http://local", {
      method: "POST", headers: auth,
      body: JSON.stringify({ model: "codex", notes: [{ kind: "error", message: "Wrong date" }] }),
    }), { params: Promise.resolve({ id: episodeId }) });
    expect(response.status).toBe(200);
    expect(sql).toHaveBeenCalledTimes(3);
    expect(sql.mock.calls[1].slice(1)).toContainEqual([showId]);

    const pending = await GET(new NextRequest(`http://local/api/council/pending?show_id=${showId}`, { headers: auth }));
    expect(await pending.json()).toEqual([{ episode_id: episodeId, run_id: "run-id", script: "Script", briefing_snapshot: "Briefing" }]);
    const forbidden = await GET(new NextRequest(`http://local/api/council/pending?show_id=${episodeId}`, { headers: auth }));
    expect(forbidden.status).toBe(403);
  });
});
