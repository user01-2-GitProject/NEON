import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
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
jest.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: jest.fn(), openAuthSessionAsync: jest.fn() }));
jest.mock("expo-linking", () => ({ createURL: () => "neonpodcasts://auth", parse: () => ({ queryParams: {} }) }));
jest.mock("expo-router", () => {
  return {
    Link: ({ children }: { children: ReactNode }) => children,
    useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
    useLocalSearchParams: () => ({}),
    Stack: { Screen: () => null },
    };
});

import Login from "../app/login";
import Browse from "../app/(tabs)/browse";
import Create from "../app/(tabs)/create";
import LiveSessions from "../app/(tabs)/live";
import { AuthProvider, useAuth } from "../lib/auth";
import { DEMO_TOKEN, demoRequest, resetDemo } from "../lib/demo";
import { ThemeProvider } from "../lib/theme-context";

function TokenProbe() {
  const { token, preview } = useAuth();
  return <>{token ? <PreviewText preview={preview} /> : null}</>;
}
function PreviewText({ preview }: { preview: boolean }) {
  const { Text } = jest.requireActual("react-native");
  return <Text>{preview ? "in preview" : "signed in"}</Text>;
}

const wrap = (ui: ReactNode) =>
  render(
    <ThemeProvider>
      <AuthProvider>{ui}</AuthProvider>
    </ThemeProvider>,
  );

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  resetDemo();
});

test("login offers Google sign-in and the preview placeholder", async () => {
  await wrap(
    <>
      <Login />
      <TokenProbe />
    </>,
  );
  expect(await screen.findByText("Sign in with Google")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Preview the app without signing in"));
  expect(await screen.findByText("in preview")).toBeTruthy();
  expect(store.neon_api_token).toBe(DEMO_TOKEN);
});

test("browse lists preview shows and follow toggles", async () => {
  store.neon_api_token = DEMO_TOKEN;
  await wrap(<Browse />);
  expect(await screen.findByText("Garage Robotics Hour")).toBeTruthy();
  expect(screen.getAllByText("Following")).toHaveLength(2);
  await fireEvent.press(screen.getAllByText("Follow")[0]);
  expect(await screen.findAllByText("Following")).toHaveLength(3);
  const { shows } = demoRequest("/api/browse") as { shows: { following: boolean }[] };
  expect(shows.filter((s) => s.following)).toHaveLength(3); // reached the (preview) backend
});

test("live tab lists the preview rooms", async () => {
  store.neon_api_token = DEMO_TOKEN;
  await wrap(<LiveSessions />);
  expect(await screen.findByText("NEON Live: the morning desk")).toBeTruthy();
  expect(screen.getByText("LIVE")).toBeTruthy();
  await waitFor(() => expect(screen.getAllByText(/participant/).length).toBeGreaterThan(0));
});

test("create tab is a clearly-labelled stub", async () => {
  await wrap(<Create />);
  expect(await screen.findByText("IN-APP CREATOR COMING SOON")).toBeTruthy();
  expect(screen.getByText("Open the show builder")).toBeTruthy();
});

test("settings in preview mode offers Exit preview and hides Delete account", async () => {
  store.neon_api_token = DEMO_TOKEN;
  const { ViewAsProvider } = jest.requireActual("../lib/view-as");
  const Settings = jest.requireActual("../app/settings").default;
  await wrap(
    <ViewAsProvider>
      <Settings />
    </ViewAsProvider>,
  );
  expect(await screen.findByText("Exit preview")).toBeTruthy();
  expect(screen.queryByText("Delete account")).toBeNull();
});
