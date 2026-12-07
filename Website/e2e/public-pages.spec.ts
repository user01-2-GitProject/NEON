import { expect, test } from "@playwright/test";

const publicPages = [
  { path: "/privacy", heading: "Privacy Policy", text: /We do not sell your personal information/ },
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
    ["All", "/", null],
    ["News", "/news", "News"],
    ["LIVE", "/live", null],
    ["Sports", "/sports", "Sports"],
    ["Comedy", "/comedy", "Comedy"],
    ["Tech", "/tech", "Tech"],
    ["Entertainment", "/entertainment", "Entertainment"],
    ["True Crime", "/true-crime", "True Crime"],
    ["Global", "/global", "Global"],
    ["H&G", "/home-and-garden", "Home & Garden"],
    ["History", "/history", "History"],
    ["Money", "/money", "Money"],
    ["Parenting", "/parenting", "Parenting"],
    ["Opinion", "/opinion", "Opinion"],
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
  for (const [oldPath, canonical] of [["/business", "/money"], ["/culture", "/parenting"]]) {
    const response = await request.get(oldPath, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(canonical);
  }
});

test("genre mastheads have distinct copy and fit the viewport", async ({ page }) => {
  for (const [slug, marker, headline, section] of [
    ["news", "The briefing", "Know what happened. Know why it matters.", "Top stories"],
    ["tech", "The signal", "What’s next, without the hype.", "Latest from the desk"],
    ["comedy", "The funny pages", "A little less serious, please.", "The funny pages"],
  ]) {
    const response = await page.goto(`/${slug}`);
    expect(response?.status()).toBe(200);
    const desk = page.getByRole("main");
    await expect(desk).toHaveAttribute("data-desk", slug);
    await expect(desk.locator(".genre-kicker")).toContainText(marker);
    await expect(desk.getByRole("list", { name: "Topics covered" })).toBeVisible();
    await expect(desk.getByText(headline, { exact: true })).toBeVisible();
    await expect(desk.locator("#genre-latest")).toHaveText(section);
    expect(await desk.evaluate((main) => main.scrollWidth <= main.clientWidth)).toBe(true);
  }
});
