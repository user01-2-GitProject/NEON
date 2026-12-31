import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { PlayerBar } from "../components/PlayerBar";
import type { FeedEpisode } from "../lib/api";
import { DownloadsProvider } from "../lib/downloads";
import { PlayerProvider, usePlayer } from "../lib/player";
import { songPlace, type StationNow } from "../lib/station";
import { ThemeProvider } from "../lib/theme-context";

// The bar above the bottom buttons: small, open, what's up next, NEON Live.

const mockStore: Record<string, string> = {};
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore[k] ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => { mockStore[k] = v; }),
  deleteItemAsync: jest.fn(async (k: string) => { delete mockStore[k]; }),
}));
const mockRouter = { push: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
let mockStatus = { playing: false, currentTime: 0, duration: 0, didJustFinish: false };
const mockPlayer = {
  replace: jest.fn(), play: jest.fn(), pause: jest.fn(), seekTo: jest.fn(async () => {}),
  setPlaybackRate: jest.fn(), setActiveForLockScreen: jest.fn(), updateLockScreenMetadata: jest.fn(),
};
jest.mock("expo-audio", () => ({
  setAudioModeAsync: jest.fn(async () => {}),
  useAudioPlayer: () => mockPlayer,
  useAudioPlayerStatus: () => mockStatus,
}));

const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-00000000000${n}`;
const EPISODE: FeedEpisode = { id: id(1), title: "The first one", published_at: null, show_id: "s", show_title: "A show", rss_token: "t", audio_url: `/api/episodes/${id(1)}/audio?feed=t` };
const track = (n: number, title: string) => ({ id: id(n), title, showTitle: "A show", src: `/api/episodes/${id(n)}/audio?feed=t`, art: "/a.jpg", seconds: 420 });
let answers: Record<string, unknown> = {};
const song = (started: number, seconds: number): StationNow => ({ on: true, at: new Date().toISOString(), dj: "Ruby Reed", now: { title: "Lamplight", src: "/songs/1.mp3", seconds, started_at: new Date(Date.now() - started * 1000).toISOString() } });

function Buttons() {
  const { play, toggleStation } = usePlayer();
  return (
    <>
      <Pressable accessibilityLabel="start" onPress={() => play(EPISODE)}><Text>start</Text></Pressable>
      <Pressable accessibilityLabel="station" onPress={toggleStation}><Text>station</Text></Pressable>
    </>
  );
}
const App = ({ children }: { children?: ReactNode }) => (
  <ThemeProvider><DownloadsProvider><PlayerProvider><Buttons /><PlayerBar />{children}</PlayerProvider></DownloadsProvider></ThemeProvider>
);

const realFetch = global.fetch;
beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  mockStatus = { playing: false, currentTime: 0, duration: 0, didJustFinish: false };
  answers = { [`/api/episodes/${id(1)}/queue`]: { episodes: [track(2, "The second one"), track(3, "The third one")] } };
  global.fetch = jest.fn(async (url: string) => {
    const path = Object.keys(answers).find((end) => String(url).endsWith(end));
    return { ok: Boolean(path), status: path ? 200 : 404, json: async () => answers[path ?? ""] } as Response;
  }) as unknown as typeof fetch;
});
afterEach(() => { global.fetch = realFetch; });

test("nothing playing, no bar", async () => {
  await render(<App />);
  expect(screen.queryByLabelText("Open the player")).toBeNull();
});

test("it opens, lists what's next, and shrinks without touching the sound", async () => {
  await render(<App />);
  await fireEvent.press(screen.getByLabelText("start"));
  await fireEvent.press(await screen.findByLabelText("Open the player"));
  expect(await screen.findByLabelText("Up next: The second one")).toBeTruthy();
  expect(screen.getByLabelText("Play The third one")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Up next: The second one"));
  expect(screen.queryByLabelText("Play The third one")).toBeNull();
  await fireEvent.press(screen.getByLabelText("Make the player small"));
  expect(screen.queryByLabelText("Playback position")).toBeNull();
  // Small always opens into the list, even after the list was closed.
  await fireEvent.press(screen.getByLabelText("Open the player"));
  expect(screen.getByLabelText("Play The third one")).toBeTruthy();
  expect(mockPlayer.replace).toHaveBeenCalledTimes(1);
  expect(mockPlayer.pause).not.toHaveBeenCalled();
});

test("the next episode starts by itself", async () => {
  const view = await render(<App />);
  await fireEvent.press(screen.getByLabelText("start"));
  await fireEvent.press(await screen.findByLabelText("Open the player"));
  await screen.findByLabelText("Up next: The second one");
  mockStatus = { playing: false, currentTime: 420, duration: 420, didJustFinish: true };
  await view.rerender(<App />);
  await waitFor(() => expect(mockPlayer.replace).toHaveBeenLastCalledWith({ uri: expect.stringContaining(`${id(2)}/audio`) }));
  expect(mockPlayer.replace).toHaveBeenCalledTimes(2);
});

test("NEON Live joins mid-song with its DJ and a lit sign, and goes dark when nothing follows", async () => {
  answers["/embed/live/now"] = song(40, 180);
  const view = await render(<App />);
  await fireEvent.press(screen.getByLabelText("station"));
  expect(await screen.findByLabelText("On air")).toBeTruthy();
  expect(screen.getByText("Lamplight")).toBeTruthy();
  expect(mockPlayer.replace).toHaveBeenLastCalledWith({ uri: expect.stringMatching(/\/songs\/1\.mp3$/) });
  mockStatus = { playing: true, currentTime: 0, duration: 180, didJustFinish: false };
  await view.rerender(<App />);
  const [[place]] = mockPlayer.seekTo.mock.calls as unknown as [[number]];
  expect(place).toBeGreaterThanOrEqual(40);
  expect(place).toBeLessThan(45);
  answers["/embed/live/now"] = { on: false, at: new Date().toISOString() };
  mockStatus = { playing: false, currentTime: 180, duration: 180, didJustFinish: true };
  await view.rerender(<App />);
  expect(await screen.findByLabelText("Off the air")).toBeTruthy();
  expect(screen.getByText("Off the air right now")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Stop and close the player"));
  expect(screen.queryByLabelText("Off the air")).toBeNull();
});

test("the place is kept for next time, and comes back paused", async () => {
  const view = await render(<App />);
  await fireEvent.press(screen.getByLabelText("start"));
  mockStatus = { playing: true, currentTime: 125, duration: 600, didJustFinish: false };
  await view.rerender(<App />);
  await waitFor(() => expect(JSON.parse(mockStore.neon_player).at).toBe(125));
  await act(async () => { await view.unmount(); });
  mockPlayer.play.mockClear();
  mockStatus = { playing: false, currentTime: 0, duration: 0, didJustFinish: false };
  await render(<App />);
  await fireEvent.press(await screen.findByLabelText("Open the player"));
  expect(screen.getByText("2:05")).toBeTruthy();
  expect(mockPlayer.play).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText("Play"));
  expect(mockPlayer.play).toHaveBeenCalledTimes(1);
});

test("the sign follows the song's own clock", () => {
  expect(songPlace(song(200, 180))).toBeNull();
  expect(songPlace({ on: false, at: "" })).toBeNull();
  expect(Math.round(songPlace(song(10, 180)) ?? -1)).toBe(10);
});
