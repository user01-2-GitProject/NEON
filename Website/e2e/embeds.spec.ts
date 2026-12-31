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

// The database is empty here, so the episode comes from the note the player
// keeps in the browser, and its sound is a second of silence.
test("the player opens, moves, shrinks and is still there after a reload", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const wav = Buffer.alloc(44 + 8000 * 60, 128);
  wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(8000 * 60, 40);
  await page.route("**/audio/**", (route) => route.fulfill({ contentType: "audio/wav", body: wav }));
  const track = (id: string, title: string) => ({ id, title, src: `/audio/${id}.wav`, showTitle: "A show", art: "/icon-192.png", seconds: 60 });
  await page.route("**/api/episodes/*/queue", (route) => route.fulfill({ json: { episodes: [track("b", "The second one")] } }));
  await page.addInitScript((saved) => { if (!localStorage.getItem("neon-player")) localStorage.setItem("neon-player", saved); },
    JSON.stringify({ track: track("a", "The first one"), time: 12, duration: 60, speed: 1, playing: false, at: Date.now() }));
  await page.goto("/about");
  const player = page.getByRole("region", { name: "Now playing" });
  await expect(player).toContainText("The first one");
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await expect(player.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await player.getByRole("button", { name: "Open the player" }).click();
  await expect(player.getByRole("slider", { name: "Seek" })).toBeVisible();
  await expect(player.getByRole("list", { name: "Up next" })).toContainText("The second one");
  // Small always opens into the list, even after the list was closed.
  await player.getByRole("button", { name: /^Up next/ }).click();
  await expect(player.getByRole("list", { name: "Up next" })).toHaveCount(0);
  await player.getByRole("button", { name: "Make the player small" }).click();
  await player.getByRole("button", { name: "Open the player" }).click();
  await expect(player.getByRole("list", { name: "Up next" })).toContainText("The second one");
  await player.getByRole("button", { name: "Make the player small" }).click();
  await expect(player.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  const nav = (await page.locator(".bottom-nav").boundingBox())!;
  const clear = async () => { const b = (await player.boundingBox())!; return b.y + b.height <= nav.y + 1 || b.x >= nav.x + nav.width || b.x + b.width <= nav.x; };
  expect(await clear()).toBe(true);
  if (info.project.name === "desktop") {
    await player.getByRole("button", { name: /^Move the player/ }).press("ArrowLeft");
    await expect.poll(async () => (await player.boundingBox())!.x).toBe(12);
    expect(await clear()).toBe(true);
  }
  await page.reload();
  await expect(player).toContainText("The first one");
  if (info.project.name === "desktop") await expect.poll(async () => (await player.boundingBox())!.x).toBe(12);
  expect(errors).toEqual([]);
});

// The local worker answers under NEON's public name, so the code in here points
// at the real website. What's checked is the page around it.
test("the live preview may be framed and runs the code people copy", async ({ page }) => {
  const res = await page.goto("/embed/preview?kind=live&form=corner&size=expanded&corner=top-left");
  expect(res?.headers()["content-security-policy"]).toContain("frame-ancestors *");
  expect(res?.headers()["x-frame-options"]).toBeUndefined();
  await expect(page.getByText("Your website", { exact: true })).toBeVisible();
  expect(await res?.text()).toContain('data-station data-position="top-left" data-size="expanded"');
});
