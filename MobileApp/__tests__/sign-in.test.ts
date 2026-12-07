import { browserSignInUrl, codeFromRedirect } from "../lib/sign-in";

test("codeFromRedirect takes only a well-formed one-time code", () => {
  const code = "nac_" + "0f".repeat(32);
  expect(codeFromRedirect(`neonpodcasts://auth?code=${code}`)).toBe(code);
  expect(codeFromRedirect(`exp://192.168.1.2:8081/--/auth?x=1&code=${code}#frag`)).toBe(code);
  // Old-style token links are ignored: the app never accepts a raw token from a link.
  expect(codeFromRedirect(`neonpodcasts://auth?token=npt_${"a".repeat(64)}`)).toBeNull();
  expect(codeFromRedirect("neonpodcasts://auth?code=nac_short")).toBeNull();
});

test("browserSignInUrl carries the redirect and the challenge", () => {
  const url = new URL(browserSignInUrl("https://example.com", "neonpodcasts://auth", "abc_DEF-123"));
  expect(url.pathname).toBe("/mobile-connect");
  expect(url.searchParams.get("redirect")).toBe("neonpodcasts://auth");
  expect(url.searchParams.get("challenge")).toBe("abc_DEF-123");
});
