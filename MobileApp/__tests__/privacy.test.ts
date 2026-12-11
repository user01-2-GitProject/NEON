import * as Crypto from "expo-crypto";
import { Platform } from "react-native";
import { baseUrl } from "../lib/config";
import { EMPTY_DRAFT } from "../lib/creator";
import { clearDraft, loadDraft, saveDraft } from "../lib/draft-store";
import { isLiveAudioPath } from "../lib/live-audio";

test("release origins require HTTPS; dev and empty optional overrides still work", () => {
  const neon = "https://neon.example";
  expect(baseUrl("https://preview.example:8443/", neon, false)).toBe("https://preview.example:8443");
  expect(baseUrl("", neon, false)).toBe(neon);
  expect(() => baseUrl("http://neon.example", neon, false)).toThrow("HTTPS");
  expect(() => baseUrl("https://user@neon.example", neon, false)).toThrow("HTTPS");
  expect(baseUrl("http://192.168.1.2:3000/", neon, true)).toBe("http://192.168.1.2:3000");
});

test("only the NEON live audio path can be used for authenticated playback", () => {
  const path = "/api/live/turns/e1d67eb8-92c4-4c44-922d-945c5f7dce8f/audio";
  expect(isLiveAudioPath(path)).toBe(true);
  expect(isLiveAudioPath(`https://media.example${path}`)).toBe(false);
  expect(isLiveAudioPath(`//media.example${path}`)).toBe(false);
  expect(isLiveAudioPath("/api/browse")).toBe(false);
});

test("drafts are isolated between sign-in sessions and never resume the old shared draft", async () => {
  const platform = jest.replaceProperty(Platform, "OS", "web");
  const values = new Map<string, string>([["neon.creator.draft.v1", JSON.stringify({
    draft: { ...EMPTY_DRAFT, title: "Old private draft" }, index: 0, hostTouched: false, savedAt: new Date().toISOString(),
  })]]);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } });
  const hash = jest.spyOn(Crypto, "digestStringAsync").mockImplementation(async (_algorithm, token) =>
    token === "first-session" ? "a".repeat(64) : "b".repeat(64),
  );
  try {
    await expect(loadDraft("first-session")).resolves.toBeNull();
    await saveDraft("first-session", { draft: { ...EMPTY_DRAFT, title: "Private draft" }, index: 0, hostTouched: false });
    expect(await loadDraft("first-session")).toMatchObject({ draft: { title: "Private draft" } });
    await expect(loadDraft("another-session")).resolves.toBeNull();
    expect([...values.keys()].some((key) => key.includes("first-session"))).toBe(false);
    await clearDraft("first-session");
    await expect(loadDraft("first-session")).resolves.toBeNull();
  } finally {
    hash.mockRestore();
    platform.restore();
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
