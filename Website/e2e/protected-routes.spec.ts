import { expect, test } from "@playwright/test";

// Signing in is optional for listening: guests can browse.
const guestPaths = ["/", "/browse", "/ask", "/live"];
const protectedPaths = ["/settings", "/profile", "/shows/new"];

for (const path of guestPaths) {
  test(`${path} opens for a guest without sign-in`, async ({ page }) => {
    await page.goto(path);
    expect(new URL(page.url()).pathname).toBe(path);
  });
}

// Create sends visitors to sign-up (they're usually new); the rest to sign-in.
for (const path of protectedPaths) {
  const door = path === "/shows/new" ? { page: "/signup", button: "Sign up with Google" } : { page: "/login", button: "Sign in with Google" };
  test(`${path} redirects an unauthenticated visitor to ${door.page}`, async ({ page }) => {
    await page.goto(path);

    const url = new URL(page.url());
    expect(url.pathname).toBe(door.page);
    expect(url.searchParams.get("next")).toBe(path);
    await expect(page.getByRole("button", { name: door.button })).toBeVisible();
  });
}
