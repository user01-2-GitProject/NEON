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

test("home links to the dedicated LIVE player", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".mini-player, .live-stage, .home-live-player, audio")).toHaveCount(0);
  // A click in the same frame as the scroll can land on the video frame that was
  // there a moment before, so click again until it lands. A covered link never would.
  await expect(async () => {
    await page.locator(".home-live-desk-link").click();
    await expect(page).toHaveURL(/\/live$/, { timeout: 2000 });
  }).toPass({ timeout: 15000 });
  await expect(page.locator(".live-stage")).toBeVisible();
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

test("the home page shows the four plans, and the plans page sells the ones in force", async ({ page, request }) => {
  const { live, plans } = (await (await request.get("/api/memberships")).json()) as { live: boolean; plans: { name: string; price_label: string }[] };
  await page.goto("/");
  await expect(page.locator("#memberships article h3")).toHaveText(plans.map((p) => p.name));
  await page.goto("/plans");
  const names = live ? plans.map((p) => p.name) : ["Free", "NEON Light", "NEON Glow"];
  for (const name of names) await expect(page.locator(`[aria-label="${name}"]`)).toBeVisible();
});
