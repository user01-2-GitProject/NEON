import { defineConfig, devices } from "@playwright/test";

// Point PLAYWRIGHT_BASE_URL at an already-running preview/prod app to test that
// instead of booting a local build (the webServer is skipped in that case).
// Port 3000 is often taken on the self-hosted runner (a preview runs there), so
// the smoke build gets its own port; PLAYWRIGHT_PORT overrides it.
const port = process.env.PLAYWRIGHT_PORT ?? "3417";
const localBaseURL = `http://127.0.0.1:${port}`;
const baseURL = (process.env.PLAYWRIGHT_BASE_URL ?? localBaseURL).replace(/\/+$/, "");

// Smoke tests run against the real Cloudflare Worker build (workerd via
// wrangler dev) with a local, empty D1 and R2. Secrets come from .dev.vars.
const devVars = [
  "AUTH_SECRET=smoke-test-dummy-secret-not-for-production-0123456789",
  "AUTH_TRUST_HOST=true",
  // Match the synthetic approved owner seeded by e2e/key-track.spec.ts.
  "OWNER_EMAILS=owner@example.com",
].join("\\n");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  use: {
    baseURL,
    trace: "off",
    // Use a preinstalled Chromium when one is provided (sandboxes, agents).
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
    headless: true,
  },
  // Phone, tablet and desktop, per the project rule.
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "tablet", use: { ...devices["iPad (gen 7)"], browserName: "chromium" } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: `printf '${devVars}\\n' > .dev.vars && npm run cf:build && npx wrangler d1 migrations apply neon --local && npx wrangler dev --local --enable-containers=false --port ${port} --ip 127.0.0.1`,
        url: localBaseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 600_000,
      },
});
