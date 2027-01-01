import { expect, test } from "@playwright/test";

// We only assert the control renders; clicking it would start real Google OAuth.
test("login page renders the Google sign-in control", async ({ page }) => {
  const response = await page.goto("/login");
  expect(response?.status()).toBe(200);

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: /Sign in to NEON/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
});

test("sign-up page offers Google and shows the plans", async ({ page }) => {
  const response = await page.goto("/signup");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: /Make your free NEON account/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up with Google" })).toBeVisible();
  // The memberships are off here: what a free account gets today, then the four plans to come.
  await expect(page.getByText("Free accounts get 1 show and 3 episodes a month.")).toBeVisible();
  await expect(page.getByText("These plans start soon:")).toBeVisible();
  for (const name of ["Listener, free", "Creator, $4.99/mo", "Producer, $9.99/mo", "Network, $19.99/mo"]) await expect(page.getByText(name)).toBeVisible();
});

test("visitors see a Sign up button in the header", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Skip intro" }).click();
  await page.getByRole("link", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/signup$/);
});
