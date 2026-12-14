import { test, expect } from "@playwright/test";

// The editor is also accessible to anonymous users in a local Next dev preview.
// The normal production smoke suite should see no editing controls.
test("LIVE studio access, layout and rehearsal", async ({ page }) => {
  const preview = process.env.NEON_STUDIO_PREVIEW === "1";
  await page.goto("/live?studio=1");
  const studio = page.locator('section[aria-labelledby="live-set-heading"]');
  if (!preview) {
    await expect(studio).toHaveCount(0);
    return;
  }
  await expect(studio.getByText("Ready", { exact: true })).toBeVisible({ timeout: 15000 });
  const click = async (name: string) => studio.getByRole("button", { name, exact: true }).click();
  const host = studio.locator('[data-kind="Character"]').first();
  const position = () => host.evaluate((n) => n.style.left);
  const initial = await position();
  await host.press("Shift+ArrowRight");
  const moved = await position();
  expect(moved).not.toBe(initial);
  await click("Undo");
  expect(await position()).toBe(initial);
  await click("Redo");
  expect(await position()).toBe(moved);
  await click("Scenes");
  await studio.getByPlaceholder("Scene name").fill("Stored shot");
  await click("Capture scene");
  await click("Night shift");
  await click("Stored shot");
  expect(await position()).toBe(moved);
  await click("Save setup");
  await expect(studio.getByText("Saved in this browser", { exact: true })).toBeVisible();
  await page.reload();
  await expect(studio.getByText("Saved setup loaded")).toBeVisible();
  expect(await position()).toBe(moved);
  await click("Clean view");
  await click("Rehearse speakers");
  await expect(studio.getByText("REHEARSAL · Nova")).toBeVisible();
  await click("Next speaker");
  await expect(studio.getByText("REHEARSAL · Rex")).toBeVisible();
  await click("Theater");
  await click("Hide controls");
  await click("Show controls");
  await click("Exit theater");
  await studio.getByLabel("Preview scene").selectOption({ label: "Radio hour" });
  await click("Edit set");
  expect(await position()).toBe(moved);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
