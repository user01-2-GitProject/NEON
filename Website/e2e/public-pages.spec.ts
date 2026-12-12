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
    ["LIVE", "/#live-player", null],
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
    // LIVE jumps to the big live player on the home page rather than a page of its own.
    const landing = path.split("#")[0];
    await expect.poll(() => new URL(page.url()).pathname).toBe(landing);
    if (heading) {
      await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    }
    if (landing === path) await expect(link).toHaveAttribute("aria-current", "page");
  }
});

test("old genre URLs redirect permanently to their canonical pages", async ({ request }) => {
  for (const [oldPath, canonical] of [["/business", "/money"], ["/culture", "/parenting"]]) {
    const response = await request.get(oldPath, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(canonical);
  }
});
