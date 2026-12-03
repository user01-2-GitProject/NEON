import { expect, test } from "@playwright/test";

// Signing in is optional for listening: guests can browse.
const guestPaths = ["/", "/browse"];
const protectedPaths = ["/settings", "/live", "/profile", "/shows/new"];

for (const path of guestPaths) {
  test(`${path} opens for a guest without sign-in`, async ({ page }) => {
    await page.goto(path);
    expect(new URL(page.url()).pathname).toBe(path);
  });
}

for (const path of protectedPaths) {
  test(`${path} redirects an unauthenticated visitor to login`, async ({ page }) => {
    await page.goto(path);

    const url = new URL(page.url());
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("next")).toBe(path);
    await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  });
}
