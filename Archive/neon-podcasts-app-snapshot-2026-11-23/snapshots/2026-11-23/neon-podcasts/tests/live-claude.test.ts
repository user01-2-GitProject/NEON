import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/settings", () => ({ resolveLlmConfig: vi.fn().mockResolvedValue({ provider: "openrouter", openRouterApiKey: "test", openRouterModel: "test/model" }) }));

describe("live reply abstraction", () => {
  it("exports a short prompt-compatible reply function", async () => {
    const { generateLiveReply } = await import("@/lib/claude");
    expect(generateLiveReply).toBeTypeOf("function");
  });
});
