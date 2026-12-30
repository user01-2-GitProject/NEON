import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { encode } from "next-auth/jwt";

// The new NEON from end to end, as a signed-in member: an idea, the four
// questions, a place in line, the plans, a show, the player and the share menu.
// It runs against the throwaway local copy that playwright.config.ts starts,
// with its own member and shows, and never asks an AI for anything.
test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), "needs the local copy and its throwaway sign-in key");
// One at a time: the second test flips a switch the others read.
test.describe.configure({ mode: "default" });

const LOCAL_KEY = "smoke-test-dummy-secret-not-for-production-0123456789"; // playwright.config.ts
const MEMBER = { id: "5a0c0000-0000-4000-8000-000000000001", email: "member@example.com" };
const SHOW = "5a0c0000-0000-4000-8000-000000000002";
const NEW_SHOW = "5a0c0000-0000-4000-8000-000000000003";
const RUN = "5a0c0000-0000-4000-8000-000000000004";
const EPISODES = ["5a0c0000-0000-4000-8000-000000000005", "5a0c0000-0000-4000-8000-000000000006"];

function local(sql: string) {
  const file = join(tmpdir(), "new-neon-seed.sql");
  writeFileSync(file, sql);
  execFileSync("npx", ["wrangler", "d1", "execute", "neon", "--local", "--file", file], { stdio: "pipe" });
}
const memberships = (on: boolean) => local(on
  ? `insert into app_settings (key, value) values ('membership_config', '{"live":true}') on conflict (key) do update set value = excluded.value;`
  : `delete from app_settings where key = 'membership_config';`);

/** Eight seconds of silence, so the player has something real to play. */
function silence(seconds = 8, rate = 8000) {
  const wav = Buffer.alloc(44 + seconds * rate, 128);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + seconds * rate, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34);
  wav.write("data", 36); wav.writeUInt32LE(seconds * rate, 40);
  return wav;
}

async function signIn(page: Page, baseURL: string) {
  // The local copy thinks it is on https in some places and http in others, and
  // the sign-in cookie has another name in each, so it gets both.
  for (const name of ["authjs.session-token", "__Secure-authjs.session-token"]) {
    const value = await encode({ secret: LOCAL_KEY, salt: name, token: { sub: MEMBER.id, email: MEMBER.email, role: "member" } });
    await page.context().addCookies([{ name, value, domain: new URL(baseURL).hostname, path: "/", httpOnly: true, sameSite: "Lax", secure: name.startsWith("__Secure-") }]);
  }
}
const shot = (page: Page, name: string, fullPage = false) =>
  page.screenshot({ path: `test-results/shots/${name}-${test.info().project.name}.png`, fullPage });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.beforeAll(() => {
  local(`
    insert or ignore into users (id, email) values ('${MEMBER.id}', '${MEMBER.email}');
    insert or ignore into shows (id, user_id, title, description, target_minutes, cadence) values
      ('${SHOW}', '${MEMBER.id}', 'Night Ferry', 'Two retired ferry hands and the boats that got away.', 10, 'manual'),
      ('${NEW_SHOW}', '${MEMBER.id}', 'Dry Rot', 'An aunt, a nephew and the boat that is winning.', 10, 'manual');
    insert or ignore into episodes (id, show_id, title, script, show_notes, audio_url, duration_seconds, status, published_at) values
      ('${EPISODES[0]}', '${SHOW}', 'The Man with Two Umbrellas', 'Bram: Evening.', 'He bought two tickets and stood between them.', '/api/episodes/${EPISODES[0]}/audio', 8, 'published', '2026-12-29T10:00:00.000Z'),
      ('${EPISODES[1]}', '${SHOW}', 'The Empty Pram', 'Odile: No.', 'Nobody came back for it.', '/api/episodes/${EPISODES[1]}/audio', 8, 'published', '2026-12-28T10:00:00.000Z');
    insert into runs (id, show_id, status) values ('${RUN}', '${NEW_SHOW}', 'running')
      on conflict (id) do update set status = 'running', error = null, started_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now');
  `);
});
test.afterAll(() => memberships(false));

test("an idea becomes a show with four answers, and a failed try loses nothing", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  const asked: { answers: Record<string, string>; request_id: string }[] = [];
  await page.route("**/api/shows/four-questions", async (route) => {
    asked.push(route.request().postDataJSON());
    if (asked.length === 1) return route.fulfill({ status: 503, json: { error: "We couldn't set up your show just now. Your answers are still here, so try again in a minute.", code: "busy" } });
    return route.fulfill({
      status: 201,
      json: {
        show: { id: NEW_SHOW, title: "Dry Rot" },
        made: {
          title: "Dry Rot", tagline: "An aunt, a nephew and the boat that is winning.", about: "One boat.", minutes: 10, genre: null,
          hosts: [{ name: "Rosa", who: "71, welded ore boats for thirty years.", voice: "x", voice_label: "American female 5" }, { name: "Theo", who: "26, drives a delivery van.", voice: "y", voice_label: "American male 3" }],
          ideas: [], chosen: [{ field: "title", text: "We named it Dry Rot." }, { field: "length", text: "Episodes are about 10 minutes." }],
        },
      },
    });
  });
  await page.route(`**/api/shows/${NEW_SHOW}/generate`, (route) => route.fulfill({ status: 202, json: { runId: RUN, kind: "standard", state: "waiting", position: 4 } }));
  await page.route(`**/api/runs/${RUN}`, (route) => route.fulfill({ json: { status: "running", state: "waiting", kind: "standard", position: 4, waiting_for: "turn", next_try_at: null } }));

  await page.goto("/");
  await expect(async () => {
    await page.getByLabel("What should your podcast be about?").fill("Fixing one old sailboat");
    await page.getByRole("button", { name: "Make my podcast" }).click();
    await expect(page).toHaveURL(/\/shows\/new\?start=idea/, { timeout: 3000 });
  }).toPass();
  await expect(page.getByLabel("What is the show about?")).toHaveValue("Fixing one old sailboat");
  await expect(page.locator(".quick-show textarea")).toHaveCount(4);
  await shot(page, "four-questions", true);

  await page.getByLabel("What is the show about?").fill("");
  await page.getByRole("button", { name: "Make my first episode" }).click();
  await expect(page.locator("#fq-problem")).toHaveText(/what the show is about/);
  await page.getByLabel("What is the show about?").fill("Fixing one old sailboat");
  await page.getByLabel("Who are the host(s)?").fill("Rosa and her nephew Theo");
  await page.getByRole("button", { name: "Make my first episode" }).click();
  await expect(page.getByText("Your answers are still here")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Who are the host(s)?")).toHaveValue("Rosa and her nephew Theo");
  await page.getByRole("button", { name: "Make my first episode" }).click();
  await expect(page.getByRole("heading", { name: "Dry Rot", level: 1 })).toBeVisible();
  await expect(page.getByText("We named it Dry Rot.")).toBeVisible();
  expect(asked[1].request_id).toBe(asked[0].request_id);
  expect(asked[1].answers).toEqual({ about: "Fixing one old sailboat", hosts: "Rosa and her nephew Theo", dynamic: "", anything: "" });
  expect(await fits(page)).toBe(true);
  await shot(page, "show-made", true);

  await page.getByRole("link", { name: "Go to my show" }).click();
  await expect(page.getByText("You're number 4 in line.")).toBeVisible();
  await shot(page, "in-line");
});

test("the home page keeps its four plans, and switching them on brings the plans page along", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  await page.goto("/plans");
  await expect(page.getByLabel("NEON Glow")).toBeVisible();
  await shot(page, "plans-today", true);
  await page.goto("/");
  await expect(page.locator("#memberships article")).toHaveCount(4);

  memberships(true);
  await page.goto("/");
  await expect(page.getByText("1 free episode a day · Up to 15 min")).toBeVisible();
  await expect(page.locator("#memberships article")).toHaveCount(4);
  await page.locator("#memberships").scrollIntoViewIfNeeded();
  await shot(page, "home-new", true);
  await page.goto("/plans");
  await expect(page.locator(".studio-tiers article")).toHaveCount(4);
  await expect(page.getByLabel("Listener").getByText("Your plan")).toBeVisible();
  await expect(page.getByLabel("Creator").getByText("Coming soon")).toBeVisible();
  await expect(page.getByLabel("NEON Glow")).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await shot(page, "plans-new", true);

  // The show page counts the same allowance.
  await page.goto(`/shows/${SHOW}`);
  await expect(page.getByText("You have 1 free episode left today.")).toBeVisible();
  await shot(page, "show-page", true);
  memberships(false);
});

test("the player keeps going from page to page, and Share opens the menu", async ({ page }) => {
  await page.route("**/api/episodes/*/audio**", (route) => route.fulfill({ body: silence(), contentType: "audio/wav" }));
  await page.goto(`/episodes/${EPISODES[0]}`);
  await page.getByRole("button", { name: "Share The Man with Two Umbrellas" }).click();
  const menu = page.getByRole("dialog", { name: /Share The Man/ });
  await expect(menu.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Bluesky" })).toHaveAttribute("href", /bsky\.app/);
  await shot(page, "share-menu");
  await menu.getByText("Put a player on your page").click();
  await expect(menu.getByLabel("Code for the player")).toHaveValue(new RegExp(`<iframe src="[^"]*/embed/episode/${EPISODES[0]}"`));
  // The local copy gives the live address here, so the player itself is asked for directly.
  await expect(menu.locator("iframe")).toHaveAttribute("src", new RegExp(`/embed/episode/${EPISODES[0]}`));
  expect(await (await page.request.get(`/embed/episode/${EPISODES[0]}`)).text()).toContain("The Man with Two Umbrellas");
  await shot(page, "share-embed");
  await menu.getByRole("button", { name: "Close" }).click();

  await page.getByRole("region", { name: /^Player/ }).getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause" }).first()).toBeVisible();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);
  const player = page.locator(".mini-player");
  await expect(player).toBeVisible();
  await expect(player.getByText("The Man with Two Umbrellas").first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, "player-small");
});
