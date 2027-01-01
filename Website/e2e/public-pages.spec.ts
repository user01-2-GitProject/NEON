import { expect, test } from "@playwright/test";

const publicPages = [
  { path: "/privacy", heading: "Privacy Policy", text: /We do not sell your personal information/ },
  { path: "/plans", heading: "Plans", text: /cancel here anytime/ },
  { path: "/terms", heading: "Terms of Service", text: /You are responsible for the content/ },
];

for (const { path, heading, text } of publicPages) {
  test(`${path} returns 200 with real content and does not redirect`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);

    expect(new URL(page.url()).pathname).toBe(path);
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    await expect(page.getByText(text)).toBeVisible();
  });
}

test("header genres open their own pages for guests", async ({ page }) => {
  const destinations = [
    ["All", "/browse", null],
    ["News", "/news", "News"],
    ["LIVE", "/live", null],
    ["Forum", "/forum", null],
    ["Sports", "/sports", "Sports"],
    ["Comedy", "/comedy", "Comedy"],
    ["Sci-Tech", "/tech", "Science, Tech & Space"],
    ["Media", "/entertainment", "Media"],
    ["Justice", "/true-crime", "Justice"],
    ["Global", "/global", "Global"],
    ["History", "/history", "History"],
    ["Parenting", "/parenting", "Parenting"],
  ] as const;

  await page.goto("/about");
  const nav = page.getByRole("navigation", { name: "Podcast genres" });
  await expect(nav.getByRole("link")).toHaveCount(destinations.length);

  for (const [label, path, heading] of destinations) {
    const link = nav.getByRole("link", { name: label, exact: true });
    await expect(link).toHaveAttribute("href", path);
    await link.click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(path);
    if (heading) {
      await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    }
    await expect(link).toHaveAttribute("aria-current", "page");
  }
});

test("old genre URLs redirect permanently to their canonical pages", async ({ request }) => {
  for (const [oldPath, canonical] of [
    ["/business", "/news"], ["/money", "/news"], ["/culture", "/parenting"],
    ["/shows/district-daily-dose", "/shows/f3f0fc02-dac5-4310-b25a-163fa8b6b861"],
    ["/feed-501-diamond-hands.xml", "/501-diamond-hands/feed.xml"],
    ["/501-diamond-hands", "/shows/c311cb0e-cea5-47dc-af10-26dce371ed51"], ["/opinion", "/browse"],
  ]) {
    const response = await request.get(oldPath, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(canonical);
  }
});

test("home links to LIVE, which says music is coming soon", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".mini-player, .live-stage, .home-live-player, audio")).toHaveCount(0);
  // A click in the same frame as the scroll can land on the video frame that was
  // there a moment before, so click again until it lands. A covered link never would.
  await expect(async () => {
    await page.locator(".home-live-desk-link").click();
    await expect(page).toHaveURL(/\/live$/, { timeout: 2000 });
  }).toPass({ timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Music, coming soon", level: 1 })).toBeVisible();
  await expect(page.locator(".radio-notes svg")).toHaveCount(7);
  // Nothing to tune in to yet.
  await expect(page.locator(".live-stage, .live-chat")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tune in" })).toHaveCount(0);
});

test("making a podcast needs an account, and the home page says so", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByText("You need a free account to make a podcast.")).toBeVisible();
  // Not just the button: the server refuses to make or write anything for a visitor.
  const show = "00000000-0000-4000-8000-000000000000";
  for (const path of ["/api/shows/spec", "/api/shows/four-questions", `/api/shows/${show}/generate`]) {
    expect((await request.post(path, { data: {} })).status(), path).toBe(401);
  }
});

test("an idea typed on the home page is still there at sign-up", async ({ page }) => {
  await page.goto("/");
  // The box can be typed in before the page is ready to save it, so try until it lands.
  await expect(async () => {
    await page.getByLabel("What should your podcast be about?").fill("Stories behind classic video games");
    await page.getByRole("button", { name: "Make my podcast" }).click();
    await expect(page).toHaveURL(/\/signup\?.*start%3Didea/, { timeout: 3000 });
  }).toPass();
  await expect(page.getByText("Stories behind classic video games")).toBeVisible();
});

test("anyone can come off the email list without signing in", async ({ page }) => {
  await page.goto("/about");
  await page.getByRole("link", { name: "Email choices" }).click();
  await expect(page).toHaveURL(/\/email-choices$/);
  await expect(async () => {
    await page.getByLabel("Take an address off the list").fill("nobody@example.com");
    await page.getByRole("button", { name: "Take me off" }).click();
    await expect(page.getByText(/it's off now/)).toBeVisible({ timeout: 3000 });
  }).toPass();
});

test("the email box at sign-up is separate from the terms and starts checked", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByRole("checkbox", { name: /Keep my email/ })).toBeChecked();
  await expect(page.getByRole("main").or(page.locator(".login-wrap")).getByRole("link", { name: "Privacy Policy" })).toBeVisible();
});

test("Ask NEON opens from the bottom bar and offers visitors a way in", async ({ page }) => {
  await page.goto("/browse");
  await expect(page.locator("main").getByText(/ask neon/i)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Ask N.E.O.N." }).click();
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.getByRole("heading", { name: "Ask NEON", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Sign in to ask" }).click();
  await expect(page).toHaveURL(/\/login\?next=\/ask$/);
});

test("the home page and the plans page offer the same plans", async ({ page, request }) => {
  const { plans } = (await (await request.get("/api/memberships")).json()) as { plans: { name: string; price_label: string }[] };
  for (const path of ["/", "/plans"]) {
    await page.goto(path);
    for (const plan of plans) await expect(page.locator(`article[aria-label="${plan.name}"] strong`)).toContainText(plan.price_label);
  }
});

test("Create a show on a genre page opens a bigger box in the middle of the screen", async ({ page }) => {
  await page.goto("/history");
  const opener = page.getByRole("button", { name: "Create a show" });
  const box = page.getByRole("dialog", { name: "Create a show" });
  const idea = box.getByRole("textbox", { name: "Start with this idea or write your own" });
  const middle = async () => {
    const at = (await box.boundingBox())!;
    const { width, height } = await page.evaluate(() => ({ width: document.documentElement.clientWidth, height: window.innerHeight }));
    expect(Math.abs(at.x + at.width / 2 - width / 2)).toBeLessThan(2);
    expect(Math.abs(at.y + at.height / 2 - height / 2)).toBeLessThan(2);
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.y).toBeGreaterThanOrEqual(0);
    return at;
  };

  await expect(box).toBeHidden();
  await opener.click();
  await expect(idea).toHaveValue("The forgotten people behind a familiar street name");
  expect((await middle()).width).toBeGreaterThan(340);
  await page.screenshot({ path: `test-results/shots/create-box-${test.info().project.name}.png` });

  // It closes three ways, and what was typed is still there.
  await idea.fill("Lighthouses nobody visits");
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await expect(opener).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(idea).toHaveValue("Lighthouses nobody visits");
  await box.getByRole("button", { name: "Close" }).click();
  await expect(box).toBeHidden();
  await opener.click();
  await page.mouse.click(4, 4);
  await expect(box).toBeHidden();

  // On a very short screen, as when a phone is on its side with the keyboard
  // up, the box scrolls and Continue can still be reached.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: 220 });
  await opener.click();
  await expect.poll(async () => (await box.boundingBox())!.height).toBeLessThanOrEqual(220);
  await middle();
  await box.getByRole("button", { name: /Continue/ }).click();
  await page.waitForURL(/start(=|%3D)idea/);
  expect(await page.evaluate(() => localStorage.getItem("neon.idea.v1"))).toBe("Lighthouses nobody visits");
});

test("The Ascent hands off to the homepage and can be replayed", async ({ page }) => {
  await page.goto("/");
  const skip = page.getByRole("button", { name: "Skip intro" });
  await expect(skip).toBeVisible();
  await expect(page.getByText("Scroll to explore")).toBeVisible();
  await expect(page.locator(".ascent-title")).toHaveText("NEON");
  await expect(page.locator(".ascent-title")).toBeInViewport({ ratio: 1 });
  await page.locator(".ascent").evaluate(el => window.scrollTo(0, el.getBoundingClientRect().height));
  await expect(skip).toHaveCount(0);
  await expect(page.locator("header.site-header")).toBeInViewport();
  await expect(page.locator(".bottom-nav")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(page.locator(".site-header-desks")).toHaveAttribute("data-pinned", "true");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.reload();
  await expect(page.getByRole("button", { name: "Replay intro" })).toBeVisible();
  await expect(skip).toHaveCount(0);
  await page.getByRole("button", { name: "Replay intro" }).click();
  await expect(page.getByText("Scroll to explore")).toBeVisible();
  await skip.click();
  await expect(page.locator("header.site-header")).toBeInViewport();
});

test("reduced motion opens the homepage directly", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("header.site-header")).toBeInViewport();
  await expect(page.locator(".ascent")).toHaveCount(0);
});

test("the intro film follows scrolling in both directions", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Play intro", exact: true })).toBeEnabled();
  const film = page.locator(".ascent video");
  const time = () => film.evaluate((video: HTMLVideoElement) => video.currentTime);
  await page.locator(".ascent").evaluate(el => window.scrollTo(0, el.getBoundingClientRect().height * 7 / 16));
  await expect.poll(time).toBeCloseTo(19.75, 0);
  await expect(page.locator(".ascent-opening")).toHaveCSS("opacity", "0");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(time).toBeCloseTo(0, 1);
  await expect(film).toHaveJSProperty("paused", true);
});

test("the intro film plays only when asked", async ({ page }) => {
  await page.goto("/");
  const play = page.getByRole("button", { name: "Play intro", exact: true });
  await expect(play).toBeEnabled();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const film = page.locator(".ascent video");
  expect(await film.evaluate((video: HTMLVideoElement) => video.played.length)).toBe(0);
  // A phone's first touch wakes the film, and it stops at once.
  await film.evaluate((video: HTMLVideoElement) => {
    video.addEventListener("pause", () => { video.dataset.stopped = "yes"; });
    window.dispatchEvent(new Event("touchstart"));
  });
  await expect(film).toHaveAttribute("data-stopped", "yes");
  await page.waitForTimeout(500);
  await expect(film).toHaveJSProperty("paused", true);
  expect(await film.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeLessThan(0.1);
  // Even if the browser starts it by itself.
  await film.evaluate((video: HTMLVideoElement) => video.play().catch(() => {}));
  await expect(film).toHaveJSProperty("paused", true);
  await play.click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(10);
  await page.mouse.wheel(0, 200);
  await expect(play).toBeVisible();
  await expect(page.locator(".ascent video")).toHaveJSProperty("paused", true);
});

test("the logo leads back to the opening scroll", async ({ page }) => {
  const title = page.locator(".ascent-title");
  await page.goto("/about");
  await page.getByRole("link", { name: "NEON, home" }).click();
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(page).toHaveURL(/\/$/);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.getByRole("button", { name: "Skip intro" }).click();
  await expect(title).toHaveCount(0);
  await expect(page.locator("header.site-header")).toBeInViewport();
  await page.waitForTimeout(300);
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.getByRole("link", { name: "NEON home", exact: true }).click();
  await expect(title).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Skip intro" }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("link", { name: "NEON, home" }).click();
  await page.waitForTimeout(300);
  await expect(title).toHaveCount(0);
});

test("the intro film fills the screen and keeps the hosts in view", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Play intro", exact: true })).toBeEnabled();
  const film = page.locator(".ascent video");
  await expect(film).toHaveCSS("object-fit", "cover");
  expect(await film.evaluate(el => [el.clientWidth, el.clientHeight])).toEqual(await page.evaluate(() => [innerWidth, innerHeight]));
  const side = async (seconds: number) => {
    await page.locator(".ascent").evaluate((el, part) => window.scrollTo(0, (el.getBoundingClientRect().height - innerHeight) * part), seconds / 39.5);
    await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeCloseTo(seconds, 0);
    return film.evaluate(el => parseFloat(el.style.objectPosition));
  };
  expect(await side(5)).toBeCloseTo(50);
  if (await page.evaluate(() => innerWidth < innerHeight)) {
    expect(await side(14.5)).toBeLessThan(35);
    expect(await side(18.5)).toBeGreaterThan(65);
  }
  expect(await side(30)).toBeCloseTo(50);
});
