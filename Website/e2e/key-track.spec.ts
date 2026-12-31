import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { encode } from "next-auth/jwt";

// Settings -> OpenRouter key track, as an owner of the throwaway local copy
// (playwright.config.ts). The answers are made up: no key exists here.
test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), "needs the local copy and its throwaway sign-in key");
test.use({ serviceWorkers: "block" });

const LOCAL_KEY = "smoke-test-dummy-secret-not-for-production-0123456789"; // playwright.config.ts
const OWNER = { id: "5a0c0000-0000-4000-8000-0000000000aa", email: "owner@example.com" };

const VIEW = {
  provider: "openrouter", openrouter_model: "", provider_source: "settings", model_source: "default",
  openrouter_key_set: true, openrouter_key_source: "settings", openrouter_key_hint: "sk-o…1111",
  openrouter_backup_key_set: true, openrouter_backup_key_source: "settings", openrouter_backup_key_hint: "sk-o…2222",
  openrouter_key_slot: "primary", openrouter_key_slot_changed_at: null as string | null, openrouter_key_slot_changed_by: "owner",
  openrouter_out_of_credit_at: null as string | null,
};
const works = { state: "works", spent_today: 4.1, limit_left: null, never_paid: false };

async function open(page: Page, baseURL: string, view: typeof VIEW) {
  for (const name of ["authjs.session-token", "__Secure-authjs.session-token"]) {
    const value = await encode({ secret: LOCAL_KEY, salt: name, token: { sub: OWNER.id, email: OWNER.email, role: "owner" } });
    await page.context().addCookies([{ name, value, domain: new URL(baseURL).hostname, path: "/", httpOnly: true, sameSite: "Lax", secure: name.startsWith("__Secure-") }]);
  }
  await page.route("**/api/settings", (route) => route.fulfill({ json: view }));
  await page.route("**/api/settings/openrouter-check", (route) => route.fulfill({ json: { main: works, backup: { ...works, spent_today: 0 }, same_account: false } }));
  await page.goto("/settings");
  return page.locator("section", { has: page.getByRole("heading", { name: "OpenRouter key track" }) });
}
const shot = (panel: ReturnType<Page["locator"]>, name: string) =>
  panel.screenshot({ path: `test-results/shots/key-track-${name}-${test.info().project.name}.png` });

test.beforeAll(() => {
  const file = join(tmpdir(), "key-track-seed.sql");
  writeFileSync(file, `insert or ignore into users (id, email, role, owner_approved) values ('${OWNER.id}', '${OWNER.email}', 'owner', 1);`);
  execFileSync("npx", ["wrangler", "d1", "execute", "neon", "--local", "--file", file], { stdio: "pipe" });
});

test("the panel says the swap happens by itself, and checks both keys", async ({ page, baseURL }) => {
  const panel = await open(page, baseURL!, VIEW);
  await expect(panel.getByTestId("key-track-active")).toHaveText("Running on: Main key");
  await expect(panel).toContainText("moves to the backup key by itself");
  await panel.getByTestId("key-track-check").click();
  await expect(panel).toContainText("different OpenRouter accounts");
  await expect(panel.getByTestId("key-track-swap")).toHaveText("Swap to backup key");
  await shot(panel, "main");
});

test("after a swap by itself it says so, and offers the way back", async ({ page, baseURL }) => {
  const panel = await open(page, baseURL!, { ...VIEW, openrouter_key_slot: "backup", openrouter_key_slot_changed_by: "auto", openrouter_key_slot_changed_at: "2026-12-31T06:05:00.000Z" });
  await expect(panel.getByTestId("key-track-active")).toContainText("the website moved by itself");
  await expect(panel.getByTestId("key-track-swap")).toHaveText("Swap back to main key");
  await shot(panel, "swapped");
});

test("with no key left it says that too", async ({ page, baseURL }) => {
  const panel = await open(page, baseURL!, { ...VIEW, openrouter_out_of_credit_at: new Date().toISOString() });
  await expect(panel.getByRole("alert")).toContainText("Both keys were out of credit");
  await shot(panel, "both-out");
});
