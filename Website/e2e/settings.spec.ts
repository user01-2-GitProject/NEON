import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { encode } from "next-auth/jwt";

const LOCAL_KEY = "smoke-test-dummy-secret-not-for-production-0123456789"; // playwright.config.ts
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsEtqH5sY0wi+hcEKLNP1WgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQELgsS2vFpH/WuLQAAAABJRU5ErkJggg==", "base64");

// Each screen size gets its own member, so runs side by side don't meet.
test("a member's Settings: four groups, and name, photo and preferences stick", async ({ page, baseURL }, info) => {
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), "writes to the local database");
  const id = `5e770000-0000-4000-8000-${String(["desktop", "tablet", "phone"].indexOf(info.project.name) + 1).padStart(12, "0")}`;
  const email = `settings-${info.project.name}@example.com`;
  const file = join(tmpdir(), `settings-${info.project.name}.sql`);
  writeFileSync(file, `delete from users where id = '${id}'; insert into users (id, email) values ('${id}', '${email}');`);
  execFileSync("npx", ["wrangler", "d1", "execute", "neon", "--local", "--file", file], { stdio: "pipe" });
  for (const name of ["authjs.session-token", "__Secure-authjs.session-token"]) {
    const value = await encode({ secret: LOCAL_KEY, salt: name, token: { sub: id, email, role: "member", signedInAt: Date.now() } });
    await page.context().addCookies([{ name, value, domain: new URL(baseURL!).hostname, path: "/", httpOnly: true, sameSite: "Lax", secure: name.startsWith("__Secure-") }]);
  }

  await page.goto("/settings");
  for (const group of ["Profile", "Preferences", "Billing", "Account"]) await expect(page.getByRole("heading", { level: 2, name: group, exact: true })).toBeVisible();

  await page.getByLabel("Display name").fill("Sam Tester");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("✅ Saved")).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator(".settings-avatar img")).toBeVisible();

  const zone = page.getByLabel("Time zone");
  await expect(zone.locator('option[value="America/Detroit"]')).toBeAttached();
  await zone.selectOption("America/Detroit");
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.getByRole("switch").click();
  await expect(page.getByRole("switch")).not.toBeChecked();

  await page.reload();
  await expect(page.getByLabel("Time zone")).toHaveValue("America/Detroit");
  await expect(page.getByRole("switch")).not.toBeChecked();
  await expect(page.getByText(/NEON version \d/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/shots/settings-${info.project.name}.png`, fullPage: true });

  const data = await (await page.request.get("/api/me/export")).json();
  expect(data.account).toMatchObject({ email, display_name: "Sam Tester", timezone: "America/Detroit" });

  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Sam Tester" })).toBeVisible();
  await expect(page.locator("main .site-circle-profile img")).toBeVisible();

  // Nothing is deleted without the code.
  expect((await page.request.delete("/api/me", { data: {} })).status()).toBe(400);

  await page.goto("/settings");
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Log out of every device" }).click();
  await page.waitForURL(/\/login/);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login/);
});
