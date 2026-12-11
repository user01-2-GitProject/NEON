import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import NowPlaying from "../app/player";
import type { FeedEpisode } from "../lib/api";
import { DownloadsProvider } from "../lib/downloads";
import { PlayerProvider, usePlayer } from "../lib/player";
import { ThemeProvider } from "../lib/theme-context";

// Regression tests for PR #297 (Now Playing screen): the seek timeline must
// stay inert until the audio reports a duration, and the 15-second
// screen-reader steps must clamp to the track. The pure seek math already
// has tests (helpers.test.ts); these pin the screen wiring around it.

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

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

// Override the expo-audio stand-in from jest.setup.ts with a status this
// file controls, so the screen can be rendered with a known duration.
const mockStatus = { playing: false, currentTime: 0, duration: 0, didJustFinish: false };
const mockPlayer = {
  replace: jest.fn(),
  play: jest.fn(),
  pause: jest.fn(),
  seekTo: jest.fn(async () => {}),
  setPlaybackRate: jest.fn(),
  setActiveForLockScreen: jest.fn(),
  updateLockScreenMetadata: jest.fn(),
};
jest.mock("expo-audio", () => ({
  setAudioModeAsync: jest.fn(async () => {}),
  useAudioPlayer: () => mockPlayer,
  useAudioPlayerStatus: () => mockStatus,
}));

const EPISODE: FeedEpisode = {
  id: "ep-1",
  title: "Test Episode",
  published_at: null,
  show_id: "show-1",
  show_title: "Test Show",
  rss_token: "test-token",
  audio_url: "https://example.invalid/ep.mp3",
};

// Starts playback from a press, the way the app itself does (the Progress
// screen's "Play it" button).
function PlayButton() {
  const { play } = usePlayer();
  return (
    <Pressable onPress={() => play(EPISODE)} accessibilityRole="button" accessibilityLabel="Start test episode">
      <Text>Start</Text>
    </Pressable>
  );
}

async function startPlaying() {
  await fireEvent.press(screen.getByLabelText("Start test episode"));
}

const wrap = (ui: ReactNode) =>
  render(
    <ThemeProvider>
      <DownloadsProvider>
        <PlayerProvider>{ui}</PlayerProvider>
      </DownloadsProvider>
    </ThemeProvider>,
  );

beforeEach(() => {
  mockStatus.playing = false;
  mockStatus.currentTime = 0;
  mockStatus.duration = 0;
  jest.clearAllMocks();
});

test("shows the empty state when nothing is playing", async () => {
  await wrap(<NowPlaying />);
  expect(await screen.findByText("Nothing is playing. Pick an episode to start listening.")).toBeTruthy();
});

test("disables seeking while the duration is still unknown", async () => {
  await wrap(
    <>
      <PlayButton />
      <NowPlaying />
    </>,
  );
  await startPlaying();
  expect(await screen.findByText("Duration unavailable")).toBeTruthy();
  expect(screen.getByText("—")).toBeTruthy();
  expect(screen.getByLabelText("Playback position").props.accessibilityState.disabled).toBe(true);
});

test("screen-reader seeks move 15 seconds within the track", async () => {
  mockStatus.currentTime = 30;
  mockStatus.duration = 600;
  await wrap(
    <>
      <PlayButton />
      <NowPlaying />
    </>,
  );
  await startPlaying();
  const seek = await screen.findByLabelText("Playback position");
  expect(screen.getByText("0:30")).toBeTruthy();
  expect(screen.getByText("-9:30")).toBeTruthy();
  await fireEvent(seek, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
  expect(mockPlayer.seekTo).toHaveBeenCalledWith(45);
  await fireEvent(seek, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
  expect(mockPlayer.seekTo).toHaveBeenCalledWith(15);
});

test("a forward-15-seconds action near the end seeks to the duration, not past it", async () => {
  mockStatus.currentTime = 595;
  mockStatus.duration = 600;
  await wrap(
    <>
      <PlayButton />
      <NowPlaying />
    </>,
  );
  await startPlaying();
  await fireEvent(await screen.findByLabelText("Playback position"), "accessibilityAction", {
    nativeEvent: { actionName: "increment" },
  });
  expect(mockPlayer.seekTo).toHaveBeenCalledWith(600);
});

test("a back-15-seconds action near the start seeks to zero, not below it", async () => {
  mockStatus.currentTime = 5;
  mockStatus.duration = 600;
  await wrap(
    <>
      <PlayButton />
      <NowPlaying />
    </>,
  );
  await startPlaying();
  await fireEvent(await screen.findByLabelText("Playback position"), "accessibilityAction", {
    nativeEvent: { actionName: "decrement" },
  });
  expect(mockPlayer.seekTo).toHaveBeenCalledWith(0);
});
