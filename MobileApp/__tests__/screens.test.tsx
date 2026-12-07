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
jest.mock("expo-crypto", () => {
  const nodeCrypto = jest.requireActual("crypto");
  return {
    CryptoDigestAlgorithm: { SHA256: "SHA-256" },
    CryptoEncoding: { BASE64: "base64" },
    getRandomBytes: (n: number) => new Uint8Array(nodeCrypto.randomBytes(n)),
    digestStringAsync: async (_alg: string, data: string) => nodeCrypto.createHash("sha256").update(data).digest("base64"),
  };
});
jest.mock("expo-auth-session/providers/google", () => ({ useIdTokenAuthRequest: () => [null, null, jest.fn()] }));
jest.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: jest.fn(), openAuthSessionAsync: jest.fn(), openBrowserAsync: jest.fn() }));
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

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  resetDemo();
});

test("login offers Google, email and (in dev) the preview", async () => {
  await wrap(
    <>
      <Login />
      <TokenProbe />
    </>,
  );
  expect(await screen.findByText("Continue with Google")).toBeTruthy();
  expect(screen.getByText("Continue with email")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Preview the app without signing in"));
  expect(await screen.findByText("in preview")).toBeTruthy();
  expect(store.neon_api_token).toBe(DEMO_TOKEN);
});

const REAL_TOKEN = "npt_" + "ab".repeat(32);
function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

test("email sign-in: send code, enter it, signed in with a real token", async () => {
  const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/api/auth/email/start")) return jsonResponse(200, { ok: true });
    if (url.endsWith("/api/auth/email/verify")) {
      const body = JSON.parse(String(init?.body));
      return body.code === "123456"
        ? jsonResponse(200, { token: REAL_TOKEN, email: body.email, role: "member" })
        : jsonResponse(401, { error: "That code isn't right. Check the email and try again." });
    }
    return jsonResponse(404, {});
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  await wrap(
    <>
      <Login />
      <TokenProbe />
    </>,
  );
  await fireEvent.press(await screen.findByText("Continue with email"));
  await fireEvent.changeText(screen.getByLabelText("Email address"), "  Me@Example.com ");
  await fireEvent.press(screen.getByText("Send me a code"));
  expect(await screen.findByText("We sent a 6-digit code to me@example.com.")).toBeTruthy();
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ email: "me@example.com" });

  await fireEvent.changeText(screen.getByLabelText("Sign-in code"), "999999");
  await fireEvent.press(screen.getByText("Sign in"));
  expect(await screen.findByText("That code isn't right. Check the email and try again.")).toBeTruthy();
  expect(store.neon_api_token).toBeUndefined();

  await fireEvent.changeText(screen.getByLabelText("Sign-in code"), "123456");
  await fireEvent.press(screen.getByText("Sign in"));
  expect(await screen.findByText("signed in")).toBeTruthy();
  expect(store.neon_api_token).toBe(REAL_TOKEN);
});

test("email sign-in rejects a bad address before calling the server", async () => {
  const fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  await wrap(<Login />);
  await fireEvent.press(await screen.findByText("Continue with email"));
  await fireEvent.changeText(screen.getByLabelText("Email address"), "nope");
  await fireEvent.press(screen.getByText("Send me a code"));
  expect(await screen.findByText("Enter a valid email address.")).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("Google (browser) sign-in sends a PKCE challenge and redeems the returned code with the verifier", async () => {
  const WebBrowser = jest.requireMock("expo-web-browser") as { openAuthSessionAsync: jest.Mock };
  const code = "nac_" + "cd".repeat(32);
  let openedUrl = "";
  WebBrowser.openAuthSessionAsync.mockImplementationOnce(async (url: string) => {
    openedUrl = url;
    return { type: "success", url: `neonpodcasts://auth?code=${code}` };
  });
  const fetchMock = jest.fn(async () => jsonResponse(200, { token: REAL_TOKEN, email: "g@example.com", role: "member" }));
  global.fetch = fetchMock as unknown as typeof fetch;
  await wrap(
    <>
      <Login />
      <TokenProbe />
    </>,
  );
  await fireEvent.press(await screen.findByText("Continue with Google"));
  expect(await screen.findByText("signed in")).toBeTruthy();
  const opened = new URL(openedUrl);
  expect(opened.pathname).toBe("/mobile-connect");
  expect(opened.searchParams.get("redirect")).toBe("neonpodcasts://auth");
  const challenge = opened.searchParams.get("challenge")!;
  expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toMatch(/\/api\/auth\/mobile\/exchange$/);
  const sent = JSON.parse(String(init.body));
  expect(sent.code).toBe(code);
  const { createHash } = jest.requireActual("crypto");
  expect(createHash("sha256").update(sent.verifier).digest("base64url")).toBe(challenge);
  expect(store.neon_api_token).toBe(REAL_TOKEN);
});

test("sign-out forgets the token and revokes it on the server", async () => {
  store.neon_api_token = REAL_TOKEN;
  const fetchMock = jest.fn(async () => jsonResponse(200, { ok: true }));
  global.fetch = fetchMock as unknown as typeof fetch;
  function SignOutButton() {
    const { signOut, token } = useAuth();
    const { Text } = jest.requireActual("react-native");
    return <Text onPress={() => void signOut()}>{token ? "sign out" : "signed out"}</Text>;
  }
  await wrap(<SignOutButton />);
  await fireEvent.press(await screen.findByText("sign out"));
  expect(await screen.findByText("signed out")).toBeTruthy();
  expect(store.neon_api_token).toBeUndefined();
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toMatch(/\/api\/auth\/mobile\/signout$/);
  expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${REAL_TOKEN}`);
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
