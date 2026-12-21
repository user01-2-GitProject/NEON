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
  await expect(page.getByText("1 show, 3 new episodes a month")).toBeVisible();
  await expect(page.getByText("NEON Light, $1.99/mo")).toBeVisible();
  await expect(page.getByText("NEON Glow, $5.99/mo")).toBeVisible();
});

test("visitors see a Sign up button in the header", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/signup$/);
});
