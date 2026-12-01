import { beforeEach, describe, expect, it, vi } from "vitest";

const { sqlMock } = vi.hoisted(() => ({ sqlMock: vi.fn() }));
vi.mock("@/lib/db", () => ({ sql: sqlMock }));

import { GET, POST } from "@/app/api/episodes/[id]/audio/route";

const params = { params: Promise.resolve({ id: "episode-1" }) };

describe("episode audio route", () => {
  beforeEach(() => sqlMock.mockReset());

  it("does not expose audio for a draft episode", async () => {
    sqlMock.mockResolvedValueOnce([]);
    const response = await GET(new Request("http://local/api/episodes/episode-1/audio"), params);
    expect(response.status).toBe(404);
  });

  it("does not publish an episode while its show is private", async () => {
    sqlMock.mockResolvedValueOnce([{ id: "episode-1", is_public: false }]);
    const response = await POST(new Request("http://local/api/episodes/episode-1/audio", {
      method: "POST",
      headers: { "content-type": "audio/mpeg" },
      body: "audio",
    }), params);
    expect(response.status).toBe(409);
    expect(sqlMock).toHaveBeenCalledTimes(1);
  });
});
