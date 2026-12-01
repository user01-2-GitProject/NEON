import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LiveStation from "@/components/LiveStation";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("LiveStation", () => {
  it("starts with a topic form and disabled talk control", () => {
    render(<LiveStation />);

    expect(screen.getByLabelText(/broadcast topic/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /start broadcast/i })).toBeTruthy();
    expect((screen.getByRole("button", { name: /start speaking/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("creates a session and renders an agent response from typed input", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/live/sessions") {
        return new Response(
          JSON.stringify({
            session: { id: "session-1", topic: "AI news", status: "active" },
            agents: [
              { id: "agent-1", name: "Nova", seat: "host", role: "Host", avatar_url: "https://images.example/nova.gif" },
              { id: "agent-2", name: "Ada", seat: "analyst", role: "Analyst" },
              { id: "agent-3", name: "Max", seat: "contrarian", role: "Contrarian" },
            ],
          }),
          { status: 201 },
        );
      }
      if (url === "/api/live/turn") {
        return new Response(
          JSON.stringify({
            turns: [
              { speakerType: "user", agentId: null, text: "What changed?" },
              { speakerType: "agent", agentId: "agent-1", text: "The market shifted." },
            ],
            responses: [],
          }),
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<LiveStation />);
    fireEvent.change(screen.getByLabelText(/broadcast topic/i), { target: { value: "AI news" } });
    fireEvent.click(screen.getByRole("button", { name: /start broadcast/i }));

    await waitFor(() => expect(screen.getByText("Nova")).toBeTruthy());
    expect(screen.getByRole("img", { name: "Nova profile picture" }).getAttribute("src")).toBe(
      "https://images.example/nova.gif",
    );
    expect((screen.getByRole("button", { name: /start speaking/i }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /type instead/i }));
    fireEvent.change(screen.getByLabelText(/typed turn/i), { target: { value: "What changed?" } });
    fireEvent.click(screen.getByRole("button", { name: /send turn/i }));

    await waitFor(() => expect(screen.getByText("The market shifted.")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith("/api/live/turn", expect.anything());
  });
});
