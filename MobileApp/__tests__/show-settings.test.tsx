import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

// Show settings: change a show's name, about, host voice, schedule, length
// and cover after it's made.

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
    saveDraft: jest.fn(async (s: object) => {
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
import ShowSettingsScreen from "../app/create/settings";
import { applySettings, aboutFromSpec, settingsError, settingsFromSpec, withAbout, type ShowSpec } from "../lib/show-settings";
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

const SPEC: ShowSpec = {
  title: "Night Shift",
  tagline: "Stories for the late crowd.",
  hosts: [{ name: "Nora", voice: "edge:en-US-EmmaNeural" }],
  cadence: "weekly",
  schedule_time: "21:00",
  timezone: "America/Detroit",
  target_minutes: 10,
  image_url: "/art/abc?u=1",
  body: "## Format\nMade-up story: A short fiction serial.\n\n## About the show\nStories for the late crowd. Short ones.\n\n## Who it's for\nNight owls",
  explicit: false,
  pronunciations: [{ term: "Nora", say_as: "NOR-ah", match: "word" }],
};

test("settings read the about section and write it back without touching the rest", () => {
  expect(aboutFromSpec(SPEC)).toBe("Stories for the late crowd. Short ones.");
  expect(aboutFromSpec({ body: "", tagline: "Just a tagline" })).toBe("Just a tagline");
  const s = settingsFromSpec(SPEC);
  expect(s).toMatchObject({ title: "Night Shift", cadence: "weekly", time: "21:00", minutes: 10, hosts: [{ name: "Nora" }] });
  const next = applySettings(SPEC, { ...s, about: "New idea entirely. Really.", hosts: [{ name: "Maeve", voice: "edge:en-IE-EmilyNeural" }], cadence: "daily", time: "07:00", minutes: 5 });
  expect(next.body).toBe("## Format\nMade-up story: A short fiction serial.\n\n## About the show\nNew idea entirely. Really.\n\n## Who it's for\nNight owls");
  expect(next).toMatchObject({ tagline: "New idea entirely.", cadence: "daily", schedule_time: "07:00", target_minutes: 5, hosts: [{ name: "Maeve", voice: "edge:en-IE-EmilyNeural" }] });
  // Untouched fields pass through; an uploaded (relative) cover goes back blank so the server keeps it.
  expect(next.pronunciations).toEqual(SPEC.pronunciations);
  expect(next.timezone).toBe("America/Detroit");
  expect(next.image_url).toBe("");
  // A brief with no about section gets one after Format.
  expect(withAbout("## Format\nNews\n\n## Hard rules\nNone", "Daily news.")).toBe("## Format\nNews\n\n## About the show\nDaily news.\n\n## Hard rules\nNone");
  expect(settingsError({ ...s, title: " " })).toMatch(/name/);
  expect(settingsError({ ...s, cadence: "daily", time: "7am" })).toMatch(/08:00/);
  expect(settingsError({ ...s, hosts: [{ name: "", voice: "x" }] })).toMatch(/host needs a name/);
});

async function makeShowInApp() {
  await wrap(<NewShow />);
  await fireEvent.changeText(await screen.findByLabelText("Show name"), "Garage Robots Weekly");
  for (let i = 0; i < 2; i++) await fireEvent.press(screen.getByLabelText("Next"));
  await fireEvent.changeText(screen.getByLabelText("What it's about"), "One robot build a week, start to finish.");
  for (let i = 0; i < 4; i++) await fireEvent.press(screen.getByLabelText("Next"));
  // The review screen can jump back to the schedule question.
  await fireEvent.press(screen.getByLabelText("Change New episodes"));
  expect(screen.getByText("How often, and how long?")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Next"));
  await fireEvent(screen.getByLabelText("Make the first episode now"), "valueChange", false);
  await fireEvent.press(screen.getByLabelText("Create show"));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  await screen.unmount();
  const mine = demoRequest("/api/me/shows") as { shows: { id: string }[] };
  return mine.shows[0].id;
}

test("show settings change the voice, schedule and name of a show already made", async () => {
  const showId = await makeShowInApp();
  mockParams = { showId };
  await wrap(<ShowSettingsScreen />);
  expect(await screen.findByText("Show settings")).toBeTruthy();
  expect(screen.getByLabelText("Show name").props.value).toBe("Garage Robots Weekly");
  await fireEvent.changeText(screen.getByLabelText("Show name"), "Robot Garage");
  await fireEvent.press(screen.getByLabelText("Host 1 voice Jack"));
  await fireEvent.changeText(screen.getByLabelText("Host 1 name"), "Jackie");
  await fireEvent.press(screen.getByLabelText("Every day"));
  await fireEvent.changeText(screen.getByLabelText("Time"), "06:30");
  await fireEvent.press(screen.getByLabelText("15 minutes"));
  await fireEvent.press(screen.getByLabelText("Save changes"));
  expect(await screen.findByText("Saved. New episodes use these settings.")).toBeTruthy();

  const { spec } = demoRequest(`/api/shows/${showId}/spec?format=json`) as { spec: ShowSpec };
  expect(spec).toMatchObject({
    title: "Robot Garage",
    cadence: "daily",
    schedule_time: "06:30",
    target_minutes: 15,
    hosts: [{ name: "Jackie", voice: "edge:en-AU-WilliamNeural" }],
  });
  expect(spec.body).toContain("## About the show\nOne robot build a week, start to finish.");

  // A bad time is caught before saving.
  await fireEvent.changeText(screen.getByLabelText("Time"), "6:30pm");
  await fireEvent.press(screen.getByLabelText("Save changes"));
  expect(screen.getByText("Use a time like 08:00.")).toBeTruthy();
});

test("the Create tab opens a show's settings, and the cover can be changed", async () => {
  const showId = await makeShowInApp();
  await wrap(<Create />);
  await fireEvent.press(await screen.findByLabelText("Settings for Garage Robots Weekly"));
  expect(mockRouter.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/create/settings", params: expect.objectContaining({ showId }) }));
  await screen.unmount();

  mockParams = { showId };
  await wrap(<ShowSettingsScreen />);
  await fireEvent.press(await screen.findByLabelText("Change cover"));
  expect(await screen.findByText("New cover saved.")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Use free cover"));
  expect(await screen.findByText(/Back to the free cover/)).toBeTruthy();
});

test("a show's cloned voices can be given to a host from the app", async () => {
  const showId = await makeShowInApp();
  const api = jest.requireActual("../lib/api");
  const cleo = { id: "0f8fad5b-d9cb-469f-a165-70867728950e", voice: "clone:0f8fad5b-d9cb-469f-a165-70867728950e", name: "Cleo" };
  const spy = jest.spyOn(api.creatorApi, "voices").mockResolvedValue([cleo]);
  mockParams = { showId };
  await wrap(<ShowSettingsScreen />);
  await fireEvent.press(await screen.findByLabelText("Host 1 voice Cleo, cloned"));
  expect(screen.getByText("Voice (now: Cleo (cloned voice))")).toBeTruthy();
  expect(screen.getByText("Cleo's own voice, cloned with their agreement.")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Save changes"));
  expect(await screen.findByText("Saved. New episodes use these settings.")).toBeTruthy();
  const { spec } = demoRequest(`/api/shows/${showId}/spec?format=json`) as { spec: ShowSpec };
  expect(spec.hosts[0].voice).toBe(cleo.voice);
  spy.mockRestore();
});

test("voice labels name cloned voices", () => {
  const { voiceLabel } = jest.requireActual("../lib/show-settings");
  expect(voiceLabel("clone:abc", [{ voice: "clone:abc", name: "Patrick" }])).toBe("Patrick (cloned voice)");
  expect(voiceLabel("clone:abc")).toBe("Cloned voice");
  expect((demoRequest("/api/shows/x/voices") as { voices: unknown[] }).voices).toEqual([]);
});
