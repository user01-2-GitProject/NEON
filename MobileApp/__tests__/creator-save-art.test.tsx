import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

// Wizard saving (Save draft, Save & finish later, autosave, resume, discard)
// and the episode-art picker on the Create tab and the progress screen.

const store: Record<string, string> = {};
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => store[k] ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    store[k] = v;
  }),
  deleteItemAsync: jest.fn(async (k: string) => {
    delete store[k];
  }),
}));
jest.mock("expo-auth-session/providers/google", () => ({ useIdTokenAuthRequest: () => [null, null, jest.fn()] }));
jest.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: jest.fn(), openAuthSessionAsync: jest.fn(), openBrowserAsync: jest.fn() }));
jest.mock("expo-linking", () => ({ createURL: () => "neonpodcasts://auth", parse: () => ({ queryParams: {} }) }));

// The phone's draft file, in memory.
let mockDraftFile: string | null = null;
jest.mock("../lib/draft-store", () => {
  const { parseSavedDraft } = jest.requireActual("../lib/creator");
  return {
    loadDraft: jest.fn(async () => parseSavedDraft(mockDraftFile)),
    saveDraft: jest.fn(async (_token: string, s: object) => {
      const full = { ...s, savedAt: "2026-12-08T15:42:00.000Z" };
      mockDraftFile = JSON.stringify(full);
      return full;
    }),
    clearDraft: jest.fn(async () => {
      mockDraftFile = null;
    }),
  };
});
const mockPick = jest.fn(async () => "file:///picked/art.jpg" as string | null);
jest.mock("../lib/pick-art", () => ({ pickEpisodeArt: () => mockPick() }));

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Link: ({ children }: { children: ReactNode }) => children,
    useRouter: () => mockRouter,
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
    Stack: { Screen: () => null },
  };
});

import Create from "../app/(tabs)/create";
import NewShow from "../app/create/new";
import Progress from "../app/create/progress";
import { AuthProvider } from "../lib/auth";
import { DEMO_TOKEN, demoRequest, resetDemo } from "../lib/demo";
import { DownloadsProvider } from "../lib/downloads";
import { PlayerProvider } from "../lib/player";
import { ThemeProvider } from "../lib/theme-context";

const wrap = (ui: ReactNode) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <DownloadsProvider>
          <PlayerProvider>{ui}</PlayerProvider>
        </DownloadsProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  store.neon_api_token = DEMO_TOKEN;
  resetDemo();
  mockParams = {};
  mockDraftFile = null;
  jest.clearAllMocks();
});

test("every question has Save draft, and a saved draft comes back where you left it", async () => {
  const first = await wrap(<NewShow />);
  await screen.findByText("Question 1 of 6");
  // Nothing to save yet.
  await fireEvent.press(screen.getByLabelText("Save draft"));
  expect(screen.getByText("Type a show name first, then save.")).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText("Show name"), "Garage Robots Weekly");
  await fireEvent.press(screen.getByLabelText("Next"));
  await fireEvent.press(screen.getByLabelText("History"));
  await fireEvent.press(screen.getByLabelText("Next"));
  await fireEvent.changeText(screen.getByLabelText("What it's about"), "One robot build a week.");
  await fireEvent.press(screen.getByLabelText("Save draft"));
  expect(await screen.findByText("Draft saved. Pick it up any time from the Create tab.")).toBeTruthy();
  expect(JSON.parse(mockDraftFile as string)).toMatchObject({ index: 2, draft: { title: "Garage Robots Weekly", kind: "history", about: "One robot build a week." } });

  await fireEvent.press(screen.getByLabelText("Save and finish later"));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  await first.unmount();

  // Opening the creator again picks it up on question 3.
  await wrap(<NewShow />);
  expect(await screen.findByText("Question 3 of 6")).toBeTruthy();
  expect(screen.getByLabelText("Saved draft")).toBeTruthy();
  expect(screen.getByLabelText("What it's about").props.value).toBe("One robot build a week.");

  // Start over clears it.
  await fireEvent.press(screen.getByLabelText("Start over"));
  expect(await screen.findByText("Question 1 of 6")).toBeTruthy();
  expect(mockDraftFile).toBeNull();
});

test("typing autosaves, and making the show clears the draft", async () => {
  jest.useFakeTimers();
  await wrap(<NewShow />);
  await screen.findByText("Question 1 of 6");
  await fireEvent.changeText(screen.getByLabelText("Show name"), "Quiet Hours");
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  expect(JSON.parse(mockDraftFile as string).draft.title).toBe("Quiet Hours");
  jest.useRealTimers();

  for (let i = 0; i < 2; i++) await fireEvent.press(screen.getByLabelText("Next"));
  await fireEvent.changeText(screen.getByLabelText("What it's about"), "Calm stories for the end of the day.");
  for (let i = 0; i < 4; i++) await fireEvent.press(screen.getByLabelText("Next"));
  await fireEvent(screen.getByLabelText("Make the first episode now"), "valueChange", false);
  await fireEvent.press(screen.getByLabelText("Create show"));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect(mockDraftFile).toBeNull();
});

test("the Create tab shows an unfinished show with Continue and Discard", async () => {
  mockDraftFile = JSON.stringify({ draft: { title: "Night Shift" }, index: 4, hostTouched: false, savedAt: "2026-12-08T15:42:00.000Z" });
  await wrap(<Create />);
  expect(await screen.findByText("Unfinished: Night Shift")).toBeTruthy();
  expect(screen.getByText(/Question 5 of 6/)).toBeTruthy();
  expect(screen.queryByLabelText("Make a new show")).toBeNull(); // one draft at a time
  await fireEvent.press(screen.getByLabelText("Continue draft"));
  expect(mockRouter.push).toHaveBeenCalledWith("/create/new");
  await fireEvent.press(screen.getByLabelText("Discard draft"));
  await waitFor(() => expect(screen.queryByText("Unfinished: Night Shift")).toBeNull());
  expect(mockDraftFile).toBeNull();
  expect(screen.getByLabelText("Make a new show")).toBeTruthy();
});

function showWithEpisode() {
  const { show } = demoRequest("/api/shows/spec", { method: "POST", body: JSON.stringify({ spec: { title: "Demo Desk", cadence: "manual" } }) }) as { show: { id: string } };
  return show.id;
}

test("a finished episode can get its own art, and go back to the show cover", async () => {
  jest.useFakeTimers();
  const showId = showWithEpisode();
  const { runId } = demoRequest(`/api/shows/${showId}/generate`, { method: "POST" }) as { runId: string };
  mockParams = { runId, showId, title: "Demo Desk" };
  await wrap(<Progress />);
  for (let i = 0; i < 5; i++) await act(async () => { jest.advanceTimersByTime(3000); });
  expect(await screen.findByText("Your episode is ready.")).toBeTruthy();
  jest.useRealTimers();

  await fireEvent.press(screen.getByLabelText("Add episode art"));
  expect(await screen.findByText("Episode art saved.")).toBeTruthy();
  expect(mockPick).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("Change episode art")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Use show cover"));
  expect(await screen.findByText("Using the show's cover.")).toBeTruthy();
  expect(screen.getByLabelText("Add episode art")).toBeTruthy();
});

test("the Create tab offers art for the latest episode; cancelling the picker uploads nothing", async () => {
  const showId = showWithEpisode();
  const { runId } = demoRequest(`/api/shows/${showId}/generate`, { method: "POST" }) as { runId: string };
  let episodeId: string | null = null;
  for (let i = 0; i < 3 && !episodeId; i++) episodeId = (demoRequest(`/api/runs/${runId}`) as { episodeId: string | null }).episodeId;
  for (let i = 0; i < 3; i++) demoRequest(`/api/episodes/${episodeId}/audio`, { method: "POST", body: JSON.stringify({ runId }) });

  mockPick.mockResolvedValueOnce(null);
  await wrap(<Create />);
  expect(await screen.findByText("Demo Desk")).toBeTruthy();
  await fireEvent.press(await screen.findByLabelText("Add episode art"));
  await waitFor(() => expect(mockPick).toHaveBeenCalledTimes(1));
  expect(screen.queryByText("Episode art saved.")).toBeNull();

  // Picking one saves it on that episode.
  await fireEvent.press(screen.getByLabelText("Add episode art"));
  expect(await screen.findByText("Episode art saved.")).toBeTruthy();
  expect(screen.getByLabelText("Change episode art")).toBeTruthy();
});
