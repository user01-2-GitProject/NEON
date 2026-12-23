import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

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
  jest.clearAllMocks();
});

async function answer(label: string, text: string) {
  await fireEvent.changeText(screen.getByLabelText(label), text);
}
async function next() {
  await fireEvent.press(screen.getByLabelText("Next"));
}

test("six questions make a show and start its first episode", async () => {
  await wrap(<NewShow />);
  expect(await screen.findByText("Question 1 of 6")).toBeTruthy();
  await next();
  expect(screen.getByText("Give the show a name.")).toBeTruthy(); // can't skip the name
  await answer("Show name", "Garage Robots Weekly");
  await next();
  expect(screen.getByText("What kind of show?")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("History"));
  await next();
  await answer("What it's about", "One weekend robot build, start to finish, every week.");
  await next();
  await answer("Who it's for", "Tinkerers");
  await next();
  // History suggests Arthur as host.
  expect(screen.getByLabelText("Host Arthur").props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByLabelText("Host Maeve"));
  await next();
  await fireEvent.press(screen.getByLabelText("Once a week"));
  await answer("Time", "18:30");
  await fireEvent.press(screen.getByLabelText("10 minutes"));
  await next();
  expect(screen.getByText("Ready to make it?")).toBeTruthy();
  expect(screen.getByText("Once a week at 18:30, about 10 min")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Create show"));

  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled());
  const call = mockRouter.replace.mock.calls[0][0];
  expect(call.pathname).toBe("/create/progress");
  expect(call.params.title).toBe("Garage Robots Weekly");
  const mine = demoRequest("/api/me/shows") as { shows: { title: string; cadence: string; schedule_time: string; latest_run: { status: string } }[] };
  expect(mine.shows[0]).toMatchObject({ title: "Garage Robots Weekly", cadence: "weekly", schedule_time: "18:30" });
  expect(mine.shows[0].latest_run.status).toBe("running");
});

test("the show is still made when the first episode is turned off", async () => {
  await wrap(<NewShow />);
  await answer("Show name", "Quiet Hours");
  for (let i = 0; i < 2; i++) await next();
  await answer("What it's about", "Calm stories for the end of the day.");
  for (let i = 0; i < 4; i++) await next();
  await fireEvent(screen.getByLabelText("Make the first episode now"), "valueChange", false);
  await fireEvent.press(screen.getByLabelText("Create show"));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect(mockRouter.replace).not.toHaveBeenCalled();
  const mine = demoRequest("/api/me/shows") as { shows: { latest_run: unknown }[] };
  expect(mine.shows[0].latest_run).toBeNull();
});

function makeShow(title = "Demo Desk") {
  const { show } = demoRequest("/api/shows/spec", { method: "POST", body: JSON.stringify({ spec: { title, cadence: "manual" } }) }) as { show: { id: string } };
  return show.id;
}

test("generate now asks first, and can be backed out of", async () => {
  makeShow();
  await wrap(<Create />);
  expect(await screen.findByText("Demo Desk")).toBeTruthy();
  expect(screen.getByText("Free accounts can have 3 shows. 2 left.")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Generate now for Demo Desk"));
  expect(screen.getByText("This uses 1 of your 5 episodes left on your plan. It takes a few minutes.")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Not now"));
  expect(mockRouter.push).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText("Generate now for Demo Desk"));
  await fireEvent.press(screen.getByLabelText("Yes, make it"));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/create/progress" })));
});

test("progress walks script -> recording -> ready, and Play it plays the episode", async () => {
  jest.useFakeTimers();
  const showId = makeShow();
  const { runId } = demoRequest(`/api/shows/${showId}/generate`, { method: "POST" }) as { runId: string };
  mockParams = { runId, showId, title: "Demo Desk" };
  await wrap(<Progress />);
  expect(await screen.findByText("Writing the script")).toBeTruthy();
  for (let i = 0; i < 5; i++) await act(async () => { jest.advanceTimersByTime(3000); });
  expect(await screen.findByText("Your episode is ready.")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Play it"));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/player"));
  jest.useRealTimers();
});

test("cancel needs a second tap, then stops the episode and frees the slot", async () => {
  jest.useFakeTimers();
  const showId = makeShow();
  const { runId } = demoRequest(`/api/shows/${showId}/generate`, { method: "POST" }) as { runId: string };
  mockParams = { runId, showId, title: "Demo Desk" };
  await wrap(<Progress />);
  await fireEvent.press(await screen.findByLabelText("Cancel episode"));
  expect(screen.getByText(/Stop making this episode\?/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Keep going"));
  await fireEvent.press(screen.getByLabelText("Cancel episode"));
  await fireEvent.press(screen.getByLabelText("Yes, cancel"));
  expect(await screen.findByText(/Cancelled\. Nothing was published/)).toBeTruthy();
  const usage = demoRequest("/api/me/usage") as { episodes_used: number };
  expect(usage.episodes_used).toBe(0);
  jest.useRealTimers();
});

test("the free show cap hides the new-show button", async () => {
  makeShow("One");
  makeShow("Two");
  makeShow("Three");
  await wrap(<Create />);
  expect(await screen.findByText("Free accounts can have 3 shows. You've made them all.")).toBeTruthy();
  expect(screen.getByLabelText("Make a new show").props.accessibilityState?.disabled ?? screen.getByLabelText("Make a new show").props.disabled).toBeTruthy();
});
