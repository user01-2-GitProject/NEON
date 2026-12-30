import { expect, test } from "@playwright/test";

// The players other websites show. The smoke database is empty, so this checks
// the doors: only players may be framed, and they answer without a sign-in.
const NOBODY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

test("only the players can be shown on another site", async ({ request }) => {
  for (const path of ["/", "/login", "/about"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
  }
  const player = await request.get("/embed/live");
  expect(player.status()).toBe(200);
  expect(player.headers()["x-frame-options"]).toBeUndefined();
  expect(player.headers()["content-security-policy"]).toContain("frame-ancestors *");
  expect(player.headers()["set-cookie"]).toBeUndefined();
  for (const path of ["/embed/settings", "/Embed/live", "/embed"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(404);
    expect(await res.text(), path).toBe("Not found");
  }
});

test("a player for something that isn't there says so politely", async ({ page }) => {
  const res = await page.goto(`/embed/episode/${NOBODY}`);
  expect(res?.status()).toBe(404);
  await expect(page.getByText("This episode isn't available right now.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Hear what's on NEON" })).toBeVisible();
});

test("the station's player runs its script under its own policy", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("/embed/live");
  await expect(page.getByText("Off the air right now")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the widget, fonts, share menu and QR code are open to guests", async ({ request }) => {
  expect((await request.get("/widget.js")).headers()["content-type"]).toContain("javascript");
  expect((await request.get("/embed-files/body.woff2")).headers()["access-control-allow-origin"]).toBe("*");
  const menu = await (await request.get("/api/share?kind=live")).json();
  expect(menu.kind).toBe("live");
  expect((await request.get("/qr/live/station")).headers()["content-type"]).toContain("image/svg+xml");
  expect((await request.get("/qr/live/station?format=png")).headers()["content-type"]).toContain("image/png");
  expect((await request.get(`/share-art/show/${NOBODY}/card.jpg`)).status()).toBe(404);
});
