import { beforeEach, describe, expect, it, vi } from "vitest";

const { sqlMock, replyMock, synthesizeMock } = vi.hoisted(() => ({ sqlMock: vi.fn(), replyMock: vi.fn(), synthesizeMock: vi.fn() }));
vi.mock("@/lib/db", () => ({ sql: sqlMock }));
vi.mock("@/lib/auth", () => ({ verifySessionToken: vi.fn().mockResolvedValue(true), SESSION_COOKIE: "np_session" }));
vi.mock("@/lib/claude", () => ({ generateLiveReply: replyMock }));
vi.mock("@/lib/tts", () => ({ synthesize: synthesizeMock }));

import { POST } from "@/app/api/live/turn/route";

const req = (body: unknown) => new Request("http://localhost/api/live/turn", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

describe("live turn route", () => {
  beforeEach(() => { sqlMock.mockReset(); replyMock.mockReset(); synthesizeMock.mockReset(); });
  it("validates session and text", async () => {
    const response = await POST(req({ sessionId: "", text: "" }));
    expect(response.status).toBe(400);
    expect(sqlMock).not.toHaveBeenCalled();
  });
  it("returns one ordered agent response with audio", async () => {
    sqlMock
      .mockResolvedValueOnce([{ id: "s1", topic: "Markets", status: "active" }])
      .mockResolvedValueOnce([{ speaker_type: "user", agent_id: null, text: "hello", sequence_no: 1 }])
      .mockResolvedValueOnce([{ id: "a1", name: "Host", seat: "host", role: "host", system_prompt: "Be clear.", voice_id: null, sort_order: 0 }])
      .mockResolvedValueOnce([{ sequence_no: 1 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ sequence_no: 2 }]);
    replyMock.mockResolvedValue("reply");
    synthesizeMock.mockResolvedValue({ audio: Buffer.from("mp3"), contentType: "audio/mpeg", provider: "fake" });
    const response = await POST(req({ sessionId: "s1", text: "hello" }));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.responses[0].text).toBe("reply");
    expect(json.responses[0].audioBase64).toBe(Buffer.from("mp3").toString("base64"));
  });
  it("does not insert an agent turn when a provider fails", async () => {
    sqlMock
      .mockResolvedValueOnce([{ id: "s1", topic: "Markets", status: "active" }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "a1", name: "Host", seat: "host", role: "host", system_prompt: "Be clear.", voice_id: null, sort_order: 0 }])
      .mockResolvedValueOnce([{ sequence_no: 1 }]);
    replyMock.mockRejectedValue(new Error("provider unavailable"));
    const response = await POST(req({ sessionId: "s1", text: "hello" }));
    expect(response.status).toBe(502);
    expect(sqlMock).toHaveBeenCalledTimes(4);
  });
});
