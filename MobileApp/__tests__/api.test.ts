jest.mock("expo-constants", () => ({ expoConfig: { extra: { apiUrl: "https://api.example.test" } } }));

import { absoluteUrl, api, apiRequest, UnauthorizedError } from "../lib/api";
import { DEMO_TOKEN, resetDemo } from "../lib/demo";

const realToken = "npt_" + "b".repeat(64);
const fetchMock = jest.fn();
beforeEach(() => {
  resetDemo();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

test("preview mode never touches the network", async () => {
  const shows = await api.browse(DEMO_TOKEN);
  expect(shows.length).toBeGreaterThan(0);
  await api.follow(DEMO_TOKEN, "demo-show-7");
  expect(fetchMock).not.toHaveBeenCalled();
});

test("real tokens call the Cloudflare API with a bearer header", async () => {
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ shows: [] }) });
  await api.browse(realToken);
  expect(fetchMock).toHaveBeenCalledWith(
    "https://api.example.test/api/browse",
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: `Bearer ${realToken}` }) }),
  );
});

test("a 401 becomes UnauthorizedError and other failures carry the server's message", async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) });
  await expect(api.me(realToken)).rejects.toBeInstanceOf(UnauthorizedError);
  fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ error: "Boom" }) });
  await expect(apiRequest(realToken, "/api/me")).rejects.toThrow("Boom");
});

test("absoluteUrl keeps any URL with a scheme and prefixes paths", () => {
  expect(absoluteUrl("/audio/1.mp3")).toBe("https://api.example.test/audio/1.mp3");
  expect(absoluteUrl("https://cdn.test/x.mp3")).toBe("https://cdn.test/x.mp3");
  expect(absoluteUrl("file:///data/x.wav")).toBe("file:///data/x.wav");
});
