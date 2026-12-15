// Regression tests for the profile picture fix: the avatar endpoint needs a
// bearer token, so it is fetched as a blob and handed to <Image> as a data URI.
jest.mock("expo-constants", () => ({ expoConfig: { extra: { apiUrl: "https://api.example.test" } } }));
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    canDismiss: () => false,
    navigate: jest.fn(),
    dismissAll: jest.fn(),
  }),
  usePathname: () => "/",
  useSegments: () => [],
}));
// A signed-in, non-preview session with a real (non-demo) token.
jest.mock("../lib/auth", () => ({
  useAuth: () => ({ token: "npt_" + "c".repeat(64), preview: false, signOut: jest.fn() }),
}));

import { render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import { fetchAuthImage } from "../lib/api";
import { UserProfileProvider, useUserProfile } from "../lib/user-profile";
import { ProfileCircle } from "../components/AppChrome";
import { ThemeProvider } from "../lib/theme-context";
import Profile from "../app/profile";

const AVATAR_URI = "data:image/png;base64,AAAA";

// Node's test environment has no FileReader; the real RN runtime does.
class FakeFileReader {
  result: string | null = null;
  onloadend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readAsDataURL() {
    this.result = AVATAR_URI;
    this.onloadend?.();
  }
}
(global as unknown as { FileReader: unknown }).FileReader = FakeFileReader;

const fetchMock = jest.fn();

// RNTL's async utilities flip IS_REACT_ACT_ENVIRONMENT off while they flush.
// The provider's load lands in that window, so React logs a "not configured to
// support act" error for these perfectly expected updates. Drop just that line;
// every other console.error still comes through.
const realConsoleError = console.error;
beforeAll(() => {
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].includes("not configured to support act")) return;
    realConsoleError(...args);
  };
});
afterAll(() => {
  console.error = realConsoleError;
});
beforeAll(() => {
  // Tell React this is a test environment so async provider updates are expected.
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

/** One /api/me answer; avatar_url is present only when the user has a picture. */
const meResponse = (avatarUrl: string | null) => ({
  ok: true,
  status: 200,
  json: async () => ({
    user: {
      id: "u1",
      email: "ada@example.test",
      role: "listener",
      display_name: "Ada Lovelace",
      username: "ada",
      avatar_url: avatarUrl,
    },
  }),
});
const avatarResponse = { ok: true, status: 200, blob: async () => ({ size: 3 }) };

function Probe() {
  const { user, avatarUri } = useUserProfile();
  return <Text>{`${user?.display_name ?? "none"}|${avatarUri ?? "no-avatar"}`}</Text>;
}

/** The uri of the first rendered <Image>, or null when there is none. */
function imageUri(node: unknown): string | null {
  if (!node || typeof node !== "object") return null;
  const n = node as { type?: string; props?: { source?: { uri?: string } }; children?: unknown[] };
  if (n.type === "Image" && n.props?.source?.uri) return n.props.source.uri;
  for (const child of n.children ?? []) {
    const hit = imageUri(child);
    if (hit) return hit;
  }
  return null;
}

const wrapped = (ui: React.ReactNode) => (
  <ThemeProvider>
    <UserProfileProvider>{ui}</UserProfileProvider>
  </ThemeProvider>
);

test("fetchAuthImage sends the bearer token and returns a data URI", async () => {
  fetchMock.mockResolvedValueOnce(avatarResponse);
  const uri = await fetchAuthImage("tok_123", "/api/me/avatar?u=abc");
  expect(fetchMock).toHaveBeenCalledWith("https://api.example.test/api/me/avatar?u=abc", {
    headers: { Authorization: "Bearer tok_123" },
  });
  expect(uri).toBe(AVATAR_URI);
});

test("fetchAuthImage returns null when the endpoint refuses or fails", async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 401 });
  expect(await fetchAuthImage("tok_123", "/api/me/avatar")).toBeNull();
  fetchMock.mockRejectedValueOnce(new Error("offline"));
  expect(await fetchAuthImage("tok_123", "/api/me/avatar")).toBeNull();
});

test("the provider loads the profile and exposes the avatar as a data URI", async () => {
  fetchMock.mockResolvedValueOnce(meResponse("/api/me/avatar?u=zzz")).mockResolvedValueOnce(avatarResponse);
  render(wrapped(<Probe />));
  await waitFor(() => expect(screen.getByText(`Ada Lovelace|${AVATAR_URI}`)).toBeTruthy());
});

test("the provider leaves the avatar empty when the user has no picture", async () => {
  fetchMock.mockResolvedValueOnce(meResponse(null));
  render(wrapped(<Probe />));
  await waitFor(() => expect(screen.getByText("Ada Lovelace|no-avatar")).toBeTruthy());
  expect(fetchMock).toHaveBeenCalledTimes(1); // no pointless avatar request
});

test("the profile circle shows the picture when there is one", async () => {
  fetchMock.mockResolvedValueOnce(meResponse("/api/me/avatar?u=zzz")).mockResolvedValueOnce(avatarResponse);
  render(wrapped(<ProfileCircle />));
  await waitFor(() => expect(imageUri(screen.toJSON())).toBe(AVATAR_URI));
  expect(screen.queryByText("A")).toBeNull();
});

test("the profile circle falls back to the initial letter", async () => {
  fetchMock.mockResolvedValueOnce(meResponse(null));
  render(wrapped(<ProfileCircle />));
  await waitFor(() => expect(screen.getByText("A")).toBeTruthy());
  expect(imageUri(screen.toJSON())).toBeNull();
});

test("the profile page shows the picture, display name and @username", async () => {
  fetchMock.mockResolvedValueOnce(meResponse("/api/me/avatar?u=zzz")).mockResolvedValueOnce(avatarResponse);
  render(wrapped(<Profile />));
  await waitFor(() => expect(screen.getByText("Ada Lovelace")).toBeTruthy());
  expect(screen.getByText("@ada")).toBeTruthy();
  expect(imageUri(screen.toJSON())).toBe(AVATAR_URI);
  // The NEON Glow row and Settings stay.
  expect(screen.getByText("★  NEON Glow")).toBeTruthy();
});
