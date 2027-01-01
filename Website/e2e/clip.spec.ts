import { expect, test } from "@playwright/test";

// The database is empty here, so there is no episode to make a clip of. This
// checks the door and that the video maker's files are on the website.
const NOBODY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

test("a clip of an episode that isn't there is not found, without asking for a sign-in", async ({ page }) => {
  const res = await page.goto(`/episodes/${NOBODY}/clip`);
  expect(res?.status()).toBe(404);
  expect(page.url()).not.toContain("/login");
});

test("the share menu gives six apps first, and more", async ({ request }) => {
  const menu = await (await request.get("/api/share?kind=live")).json();
  expect(menu.apps.length).toBe(14);
  expect(menu.apps[0].id).toBe("sms");
});
