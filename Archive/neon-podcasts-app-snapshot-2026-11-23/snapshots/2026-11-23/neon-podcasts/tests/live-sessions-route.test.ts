import { beforeEach, describe, expect, it, vi } from "vitest";

const { sqlMock } = vi.hoisted(() => ({ sqlMock: vi.fn() }));
vi.mock("@/lib/db", () => ({ sql: sqlMock }));
vi.mock("@/lib/auth", () => ({ verifySessionToken: vi.fn().mockResolvedValue(true), SESSION_COOKIE: "np_session" }));

import { GET, POST } from "@/app/api/live/sessions/route";

const request = (body?: unknown, url = "http://localhost/api/live/sessions") =>
  new Request(url, { method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, headers: { "content-type": "application/json" } });

describe("live sessions route", () => {
  beforeEach(() => sqlMock.mockReset());
  it("rejects a blank topic", async () => {
    const response = await POST(request({ topic: "  " }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "topic is required" });
    expect(sqlMock).not.toHaveBeenCalled();
  });
  it("creates an active session with the active agent seats", async () => {
    sqlMock
      .mockResolvedValueOnce([{ id: "s1", topic: "Markets", status: "active" }])
      .mockResolvedValueOnce([
        { id: "a1", name: "Host", seat: "host", role: "host", sort_order: 0, avatar_url: "https://example.com/host.gif" },
        { id: "a2", name: "Analyst", seat: "analyst", role: "analyst", sort_order: 1 },
      ]);
    const response = await POST(request({ topic: " Markets " }));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      session: { id: "s1", topic: "Markets", status: "active" },
      agents: [
        { id: "a1", name: "Host", seat: "host", role: "host", sort_order: 0, avatar_url: "https://example.com/host.gif" },
        { id: "a2", name: "Analyst", seat: "analyst", role: "analyst", sort_order: 1 },
      ],
      turns: [],
    });
    expect(sqlMock.mock.calls[1][0].join(" ")).toContain("avatar_url");
  });
  it("returns 404 for an unknown session", async () => {
    sqlMock.mockResolvedValue([]);
    const response = await GET(new Request("http://localhost/api/live/sessions?id=missing"));
    expect(response.status).toBe(404);
  });
});
