import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { readAnswers, readDesign, showFromDesign } from "@/lib/four-questions";

// The new NEON from end to end, as a signed-in member: an idea, the four
// questions, a place in line, the plans, a show, the player and the share menu.
// It runs against the throwaway local copy that playwright.config.ts starts,
// with its own member and shows, and never asks an AI for anything.
test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), "needs the local copy and its throwaway sign-in key");
// One at a time: the plans test flips a switch the others read.
test.describe.configure({ mode: "default" });
// The site's service worker fetches for the page, past the made-up answers below.
test.use({ serviceWorkers: "block" });

const LOCAL_KEY = "smoke-test-dummy-secret-not-for-production-0123456789"; // playwright.config.ts
const MEMBER = { id: "5a0c0000-0000-4000-8000-000000000001", email: "member@example.com" };
const SHOW = "5a0c0000-0000-4000-8000-000000000002";
const NEW_SHOW = "5a0c0000-0000-4000-8000-000000000003";
const RUN = "5a0c0000-0000-4000-8000-000000000004";
const DONE = "5a0c0000-0000-4000-8000-000000000007";
const PRESS_SHOW = "5a0c0000-0000-4000-8000-000000000008";
const PRESS_RUN = "5a0c0000-0000-4000-8000-000000000009";
const OTHER_SHOW = "5a0c0000-0000-4000-8000-000000000010";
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
      ('${PRESS_SHOW}', '${MEMBER.id}', 'Slow Bread', 'A baker and the oven that sulks.', 10, 'manual'),
      ('${NEW_SHOW}', '${MEMBER.id}', 'Dry Rot', 'An aunt, a nephew and the boat that is winning.', 10, 'manual');
    insert or ignore into episodes (id, show_id, title, script, show_notes, audio_url, duration_seconds, status, published_at) values
      ('${EPISODES[0]}', '${SHOW}', 'The Man with Two Umbrellas', 'Bram: Evening.', 'He bought two tickets and stood between them.', '/api/episodes/${EPISODES[0]}/audio', 8, 'published', '2026-12-29T10:00:00.000Z'),
      ('${EPISODES[1]}', '${SHOW}', 'The Empty Pram', 'Odile: No.', 'Nobody came back for it.', '/api/episodes/${EPISODES[1]}/audio', 8, 'published', '2026-12-28T10:00:00.000Z');
    insert or ignore into runs (id, show_id, episode_id, status) values ('${DONE}', '${SHOW}', '${EPISODES[0]}', 'done');
    insert into runs (id, show_id, status) values ('${RUN}', '${NEW_SHOW}', 'running')
      on conflict (id) do update set status = 'running', error = null, started_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now');
  `);
});
test.afterAll(() => memberships(false));

/** What NEON would work out for "Fixing one old sailboat". Made up here: no AI. */
const PLAN = {
  kokoro: false,
  chosen: [{ field: "replaced", text: "We can't use Popeye, so we made an original host instead." }, { field: "title", text: "We named it Dry Rot." }],
  spec: showFromDesign(readDesign({
    titles: ["Dry Rot"], tagline: "An aunt, a nephew and the boat that is winning.", facts: "owner", when: "timeless",
    target: "One 1974 sloop in one driveway, one repair an episode.", listener: "People with an unfinished project", sound: "Dry, warm and a bit cross.",
    hosts: [
      { name: "Rosa", gender: "woman", who: "71, welded ore boats for thirty years.", talks: "Short. Asks one question and waits.", habit: "Taps the hull before she answers.", touchy: "Shortcuts.", lines: ["Did the video get wet?", "Sand it again."] },
      { name: "Theo", gender: "man", who: "26, drives a delivery van.", talks: "Fast, corrects himself halfway.", habit: "Counts the money left.", touchy: "Being called the help.", lines: ["Okay, so, no.", "I had a plan."] },
    ],
    moves: ["Theo quotes a video, Rosa asks if the video ever got wet."], exchange: [],
    shape: ["What broke since last time", "One repair, start to finish"], ideas: ["The garboard plank", "The bilge pump that isn't", "Paint day", "The wrong screws"], keep: ["The boat has no name yet"],
  }), readAnswers({ about: "Fixing one old sailboat", hosts: "Rosa and her nephew Theo" })),
};

test("four answers go straight to the details, and one button makes the show", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  type Asked = { step?: string; answers?: Record<string, string>; spec?: typeof PLAN.spec; request_id: string };
  const asked: Asked[] = [];
  let letPlanThrough = () => {};
  const slowPlan = new Promise<void>((resolve) => { letPlanThrough = resolve; });
  await page.route("**/api/shows/four-questions", async (route) => {
    const body = route.request().postDataJSON() as Asked;
    asked.push(body);
    if (asked.length === 1) return route.fulfill({ status: 503, json: { error: "We couldn't set up your show just now. Your answers are still here, so try again in a minute.", code: "busy" } });
    if (body.step === "plan") { await slowPlan; return route.fulfill({ json: { plan: PLAN } }); }
    return route.fulfill({ status: 201, json: { show: { id: NEW_SHOW, title: "Dry Rot" } } });
  });
  let started = 0;
  const art: string[] = [];
  await page.route(`**/api/shows/${NEW_SHOW}/artwork*`, (route) => { expect(started).toBe(0); art.push(new URL(route.request().url()).search); return route.fulfill({ json: { image_url: "x" } }); });
  await page.route(`**/api/shows/${NEW_SHOW}/generate`, (route) => { started++; return route.fulfill({ status: 202, json: { runId: RUN, kind: "standard", state: "waiting", position: 4 } }); });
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

  const next = page.getByRole("button", { name: "Next", exact: true });
  await page.getByLabel("What is the show about?").fill("");
  await next.click();
  await expect(page.locator("#fq-problem")).toHaveText(/what the show is about/);
  await page.getByLabel("What is the show about?").fill("Fixing one old sailboat");
  await page.getByLabel("Who are the host(s)?").fill("Rosa and her nephew Theo");
  await next.click();
  await expect(page.getByText("Your answers are still here")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Who are the host(s)?")).toHaveValue("Rosa and her nephew Theo");

  // Straight to the details, with the button there before they are worked out.
  await next.click();
  await expect(page.getByRole("heading", { name: "Add more details, or make the show as is?", level: 1 })).toBeVisible();
  const make = page.getByRole("button", { name: "Generate episode" });
  await expect(make).toBeEnabled();
  await expect(make).toBeInViewport({ ratio: 1 });
  await shot(page, "details-working");
  letPlanThrough();
  const name = page.getByLabel("Name", { exact: true }).first();
  await expect(name).toHaveValue("Dry Rot");
  await expect(page.getByText("We can't use Popeye")).toBeVisible();
  await expect(make).toBeInViewport({ ratio: 1 });
  expect(await fits(page)).toBe(true);
  await shot(page, "details");
  await shot(page, "details-whole", true);

  // A change is kept in this browser, and coming back never asks the AI again.
  await name.fill("Dry Rot Forever");
  await name.blur();
  await page.reload();
  await expect(name).toHaveValue("Dry Rot Forever");
  await page.getByRole("button", { name: "Back to the four questions" }).click();
  await next.click();
  await expect(name).toHaveValue("Dry Rot Forever");
  expect(asked).toHaveLength(2);
  expect(asked[1].request_id).toBe(asked[0].request_id);
  expect(asked[1].answers).toEqual({ about: "Fixing one old sailboat", hosts: "Rosa and her nephew Theo", dynamic: "", anything: "" });

  // Both covers can be added before the show exists. They go in with it.
  const picture = { name: "cover.png", mimeType: "image/png", buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 60, height: 60 } }) };
  await expect(page.getByRole("button", { name: "Upload show cover" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload episode cover" })).toBeVisible();
  const files = page.locator('.show-covers input[type="file"]');
  await files.nth(0).setInputFiles(picture);
  await files.nth(1).setInputFiles(picture);
  await expect(page.getByAltText("Show cover", { exact: true })).toBeVisible();
  await expect(page.getByAltText("Episode cover", { exact: true })).toBeVisible();
  await shot(page, "details-covers");

  // Any voice can be heard before it's picked, one at a time.
  const heard: string[] = [];
  await page.route("**/api/voices/sample?*", (route) => { heard.push(new URL(route.request().url()).searchParams.get("voice")!); return route.fulfill({ contentType: "audio/wav", body: silence() }); });
  const rosa = page.getByRole("region", { name: "Rosa" });
  await rosa.getByText("Hear every voice").click();
  const plays = rosa.getByRole("button", { name: /^Play / });
  await plays.nth(1).click();
  await expect(plays.nth(1)).toHaveText("■ Stop");
  await plays.nth(2).click();
  await expect(plays.nth(2)).toHaveText("■ Stop");
  await expect(plays.nth(1)).toHaveText("▶ Hear");
  await shot(page, "details-voices");
  await plays.nth(2).click();
  await expect(plays.nth(2)).toHaveText("▶ Hear");
  expect(new Set(heard).size).toBe(2);
  await rosa.getByRole("button", { name: /^Pick Australian female/ }).click();
  await expect(rosa.getByLabel("Voice", { exact: true })).toHaveValue("edge:en-AU-NatashaNeural");

  // Still in reach at the bottom, and nothing covers it.
  const idea = page.getByLabel("Add: episode idea");
  await idea.fill("The horn that answered back");
  await page.getByLabel("Facts to look up before each episode").scrollIntoViewIfNeeded();
  await expect(make).toBeInViewport({ ratio: 1 });
  await shot(page, "details-scrolled");
  await make.click();
  await expect(page).toHaveURL(new RegExp(`/shows/${NEW_SHOW}\\?runId=`));
  await expect(page.getByText("You're number 4 in line.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your episode is being made" })).toBeVisible();
  await shot(page, "in-line");
  expect(art.sort()).toEqual(["", "?episode=1"]);
  expect(started).toBe(1);
  expect(asked).toHaveLength(3);
  expect(asked[2].request_id).toBe(asked[0].request_id);
  expect(asked[2].spec!.title).toBe("Dry Rot Forever");
  expect(asked[2].spec!.hosts[0]).toEqual({ name: "Rosa", voice: "edge:en-AU-NatashaNeural" });
  expect(asked[2].spec!.body).toContain("- The horn that answered back");
});

test("pressing the button early makes exactly what NEON worked out", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  const made: unknown[] = [];
  let letPlanThrough = () => {};
  const slowPlan = new Promise<void>((resolve) => { letPlanThrough = resolve; });
  await page.route("**/api/shows/four-questions", async (route) => {
    const body = route.request().postDataJSON();
    if (body.step === "plan") { await slowPlan; return route.fulfill({ json: { plan: PLAN } }); }
    made.push(body.spec);
    return route.fulfill({ status: 201, json: { show: { id: NEW_SHOW, title: "Dry Rot" } } });
  });
  await page.route(`**/api/shows/${NEW_SHOW}/generate`, (route) => route.fulfill({ status: 202, json: { runId: RUN } }));
  await page.goto("/shows/new");
  await page.getByLabel("What is the show about?").fill("Fixing one old sailboat");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Generate episode" }).click();
  await expect(page.getByRole("button", { name: "Finishing the details first…" })).toBeVisible();
  expect(made).toHaveLength(0);
  letPlanThrough();
  await expect(page).toHaveURL(new RegExp(`/shows/${NEW_SHOW}\\?runId=`));
  expect(made).toEqual([JSON.parse(JSON.stringify(PLAN.spec))]);
});

test("Create opens the four questions, and any line of a show can be changed", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  await page.goto("/browse");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "CREATE" }).click();
  await expect(page.locator(".quick-show textarea")).toHaveCount(4);
  await expect(page.locator('main a[href*="guided"], .quick-show a[href*="form=card"]')).toHaveCount(0);

  await page.goto(`/shows/${SHOW}`);
  await page.getByRole("link", { name: "Change anything" }).click();
  await expect(page.getByRole("heading", { name: "Change anything about Night Ferry" })).toBeVisible();
  const name = page.getByRole("region", { name: "The show" }).getByLabel("Name", { exact: true });
  await expect(name).toHaveValue("Night Ferry");
  expect(await fits(page)).toBe(true);
  await shot(page, "change-anything", true);
  // Saving asks the content check, which has no AI here, so the answer is made up.
  await page.route(`**/api/shows/${SHOW}/lines`, (route) => {
    const [change] = route.request().postDataJSON().changes;
    expect(change).toMatchObject({ was: "Night Ferry", value: "Last Boat Over" });
    return route.fulfill({ status: 400, json: { error: "Another show has that name.", code: "value", key: change.key } });
  });
  await name.fill("Last Boat Over");
  await name.blur();
  await expect(page.getByText("Another show has that name.")).toBeVisible();
  await expect(name).toHaveValue("Last Boat Over");

  // A refused idea stays in its box.
  await page.unroute(`**/api/shows/${SHOW}/lines`);
  await page.route(`**/api/shows/${SHOW}/lines`, (route) => route.fulfill(route.request().method() === "GET"
    ? { json: { groups: [{ id: "ideas", label: "Coming up", lines: [], add: { key: "ideas.new", label: "Add: episode idea", max: 140 } }] } }
    : { status: 400, json: { error: "That one's too long.", code: "value" } }));
  await page.reload();
  const add = page.locator('.show-lines form input[name="new"]').first();
  await add.fill("The horn that answered back");
  await add.press("Enter");
  await expect(page.getByText("That one's too long.")).toBeVisible();
  await expect(add).toHaveValue("The horn that answered back");
});

test("a show that exists: change a line, generate, watch it, play it", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  const order: string[] = [];
  let refuse = true;
  const groups = (value: string) => [{ id: "show", label: "The show", lines: [{ key: "tagline", label: "One line about it", value, kind: "text", max: 200, required: true, can_rate: false, feeling: null }] }];
  await page.route(`**/api/shows/${SHOW}/lines`, (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { groups: groups("Two ferry hands.") } });
    const { value } = route.request().postDataJSON().changes[0];
    if (refuse) return route.fulfill({ status: 400, json: { error: "Say it another way.", code: "value", key: "tagline" } });
    order.push(value);
    return route.fulfill({ json: { groups: groups(value) } });
  });
  await page.route(`**/api/shows/${SHOW}/generate`, (route) => { order.push("generate"); return route.fulfill({ status: 202, json: { runId: DONE } }); });
  await page.goto(`/shows/${SHOW}/lines`);
  await expect(page.getByRole("button", { name: "Upload show cover" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload episode cover" })).toBeVisible();
  const generate = page.getByRole("button", { name: "Generate episode" });
  await expect(generate).toBeInViewport({ ratio: 1 });
  await shot(page, "change-existing");

  // Nothing starts while a change was refused, and typing that was never "saved" counts.
  const line = page.getByLabel("One line about it");
  await line.fill("Two hands, one ferry.");
  await generate.click();
  await expect(page.getByText("One change didn't save yet.")).toBeVisible();
  expect(order).toEqual([]);
  refuse = false;
  await line.fill("Two hands and one ferry.");
  await generate.click();
  await expect(page).toHaveURL(new RegExp(`/shows/${SHOW}\\?runId=${DONE}`));
  expect(order).toEqual(["Two hands and one ferry.", "generate"]);

  await page.route("**/api/episodes/*/audio**", (route) => route.fulfill({ body: silence(), contentType: "audio/wav" }));
  await expect(page.getByRole("heading", { name: "Your episode is ready" })).toBeVisible();
  await shot(page, "episode-ready");
  await page.getByRole("button", { name: "▶ Play episode" }).click();
  await expect(page.getByRole("button", { name: "❚❚ Pause" })).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test("something moves from the moment of the press, and a failure stays put with a way to try again", async ({ page, baseURL }) => {
  local(`delete from runs where show_id = '${PRESS_SHOW}';`);
  await signIn(page, baseURL!);
  let answer = () => {};
  const slow = new Promise<void>((resolve) => { answer = resolve; });
  let presses = 0;
  await page.route(`**/api/shows/${PRESS_SHOW}/generate`, async (route) => { presses++; await slow; return route.fulfill({ status: 202, json: { runId: PRESS_RUN } }); });
  await page.goto(`/shows/${PRESS_SHOW}/lines`);
  await page.getByRole("button", { name: "Generate episode" }).click();
  await expect(page.getByRole("button", { name: "Starting your episode…" })).toBeVisible();
  await expect(page.locator("button .spinner")).toBeVisible();
  local(`insert into runs (id, show_id, status) values ('${PRESS_RUN}', '${PRESS_SHOW}', 'running');`);
  answer();
  await expect(page.getByRole("heading", { name: "Your episode is being made" })).toBeInViewport();
  await expect(page.getByText(/^Working for .*sec so far$/)).toBeVisible();
  await shot(page, "episode-being-made");
  // A reload with no run in the address finds it again.
  await page.goto(`/shows/${PRESS_SHOW}`);
  await expect(page.getByRole("heading", { name: "Your episode is being made" })).toBeVisible();

  local(`update runs set status = 'failed', error = 'Couldn''t look things up for this episode (the search came back empty).' where id = '${PRESS_RUN}';`);
  await expect(page.getByRole("heading", { name: "Your episode didn't get made" })).toBeVisible({ timeout: 15_000 });
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(page.getByText("NEON couldn't find the facts it needed for this episode just now.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your episode is being made" })).toHaveCount(0);
  }
  expect(await fits(page)).toBe(true);
  await shot(page, "episode-failed");
  expect(presses).toBe(1);
});

test("a show's page leads with one button, and the extras wait under Advanced options", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  await page.goto(`/shows/${SHOW}`);
  await expect(page.getByRole("button", { name: "Generate episode" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("link", { name: "Change anything" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload show cover" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload episode cover" })).toBeVisible();
  const extras = [page.getByRole("link", { name: /Edit show/ }), page.getByRole("link", { name: /Edit schedule/ }), page.getByText("RSS feed:"), page.getByRole("heading", { name: "Run history" })];
  for (const extra of extras) await expect(extra).toBeHidden();
  expect(await fits(page)).toBe(true);
  await shot(page, "show-page-simple", true);
  await page.getByText("Advanced options", { exact: true }).click();
  for (const extra of extras) await expect(extra).toBeVisible();
  expect(await fits(page)).toBe(true);
  // A link that points into it opens it.
  await page.goto("/browse");
  await page.goto(`/shows/${SHOW}#advanced`);
  await expect(extras[0]).toBeVisible();
  // Listeners never see any of it.
  await page.context().clearCookies();
  await page.goto(`/shows/${SHOW}`);
  await expect(page.getByRole("heading", { name: "Night Ferry", level: 1 })).toBeVisible();
  await expect(page.getByText("Advanced options")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Generate|Upload/ })).toHaveCount(0);
});

test("a member never sees a Generate button on someone else's show", async ({ page, baseURL }) => {
  local(`insert or ignore into shows (id, title, description, target_minutes, cadence) values ('${OTHER_SHOW}', 'Not Yours', 'Made by somebody else.', 10, 'manual');`);
  await signIn(page, baseURL!);
  await page.goto(`/shows/${OTHER_SHOW}`);
  await expect(page.getByRole("heading", { name: "Not Yours", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /Generate|Upload/ })).toHaveCount(0);
  await expect(page.getByText("Advanced options")).toHaveCount(0);
  // Pressing it could only ever fail for them.
  expect((await page.request.post(`/api/shows/${OTHER_SHOW}/generate`)).status()).toBe(404);
});

test("both pages show the four plans, and nothing can be bought until they are switched on", async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  await page.goto("/");
  await expect(page.locator("#memberships article")).toHaveCount(4);
  const home = await page.locator("#memberships article strong").allInnerTexts();
  await page.goto("/plans");
  expect(await page.locator(".studio-tiers article strong").allInnerTexts()).toEqual(home);
  await expect(page.getByText(/These plans start soon/)).toBeVisible();
  await expect(page.getByLabel("Listener").getByText("1 free episode a day for each show")).toBeVisible();
  await expect(page.locator(".studio-tiers").getByText("1 standard episode a day for each show")).toHaveCount(3);
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  for (const plan of ["creator", "network"]) {
    expect((await page.request.post("/api/billing/stripe/checkout", { data: { plan } })).status()).toBe(503);
  }
  expect(await fits(page)).toBe(true);
  await shot(page, "plans", true);

  memberships(true);
  await page.goto("/plans");
  await expect(page.getByLabel("Listener").getByText("Your plan")).toBeVisible();
  await expect(page.getByLabel("Creator").getByText("Coming soon")).toBeVisible();
  await expect(page.getByText(/These plans start soon/)).toHaveCount(0);

  // The show page counts the same allowance.
  await page.goto(`/shows/${SHOW}`);
  await expect(page.getByText("This show has 1 free episode left today.")).toBeVisible();
  await shot(page, "show-page", true);

  // On sale: a Creator picks the kind of episode, and is told what each one is.
  local(`
    update app_settings set value = '{"live":true,"premiumOpen":true,"onSale":true}' where key = 'membership_config';
    update users set membership = 'creator' where id = '${MEMBER.id}';`);
  await page.goto(`/shows/${SHOW}`);
  await expect(page.getByText(/may wait in line/)).toBeVisible();
  await shot(page, "kind-standard");
  await page.getByLabel("Kind of episode").selectOption("premium");
  await expect(page.getByText(/never waits in line for free AI/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, "kind-premium");
  await page.goto("/plans");
  await expect(page.getByLabel("Creator").getByText("Your plan")).toBeVisible();
  await expect(page.getByLabel("Network").getByText("Coming soon")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What's a premium episode?" })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, "plans-on", true);
  expect((await page.request.post("/api/billing/stripe/checkout", { data: { plan: "network" } })).status()).toBe(503);
  local(`update users set membership = null where id = '${MEMBER.id}';`);
  memberships(false);
});

test("the player keeps going from page to page, and Share opens the menu", async ({ page }) => {
  await page.route("**/api/episodes/*/audio**", (route) => route.fulfill({ body: silence(), contentType: "audio/wav" }));
  await page.goto(`/episodes/${EPISODES[0]}`);
  await page.getByRole("button", { name: "Share The Man with Two Umbrellas" }).click();
  const menu = page.getByRole("dialog", { name: /Share The Man/ });
  await expect(menu.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Bluesky", includeHidden: true })).toHaveAttribute("href", /bsky\.app/);
  // A visitor isn't offered the maker's clip. The rest is folded away.
  await expect(menu.getByRole("link", { name: "Make a video clip" })).toHaveCount(0);
  await expect(menu.getByRole("link", { name: "Facebook" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Download episode" })).toHaveAttribute("href", new RegExp(`/api/episodes/${EPISODES[0]}/audio\\?feed=[^&]+&download=1$`));
  await expect(menu.getByRole("link", { name: "Tumblr" })).toBeHidden();
  await shot(page, "share-menu");
  await menu.getByText("More places").click();
  await expect(menu.getByRole("link", { name: "Bluesky" })).toBeVisible();
  await menu.getByText("Player for your website").click();
  await expect(menu.getByLabel("Code for the player")).toHaveValue(new RegExp(`<iframe src="[^"]*/embed/episode/${EPISODES[0]}"`));
  // The local copy gives the live address here, so the player itself is asked for directly.
  await expect(menu.locator("iframe")).toHaveAttribute("src", new RegExp(`/embed/episode/${EPISODES[0]}`));
  expect(await (await page.request.get(`/embed/episode/${EPISODES[0]}`)).text()).toContain("The Man with Two Umbrellas");
  await shot(page, "share-embed");
  await menu.getByRole("button", { name: "Close" }).click();

  // The page has it too, beside Share.
  await expect(page.locator(".episode-actions").getByRole("link", { name: "Download episode" })).toBeVisible();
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

test("genre squares keep episode links, correction flags and keyboard playback", async ({ page }) => {
  local(`update shows set genres = '["history"]', is_official = 1 where id = '${SHOW}';
    update episodes set corrections = '[{"kind":"wrong","note":"A synthetic fact check."}]' where id = '${EPISODES[0]}';
    with recursive n(i) as (select 1 union all select i+1 from n where i < 241)
    insert or ignore into episodes (id, show_id, title, audio_url, status, published_at)
      select 'genre-fixture-' || i, '${PRESS_SHOW}', 'Unrelated newer ' || i, '/audio/test.wav', 'published', '2026-12-30T10:00:00.000Z' from n;`);
  try {
    await page.route("**/api/episodes/*/audio**", (route) => route.fulfill({ body: silence(60), contentType: "audio/wav" }));
    await page.goto("/history");
    const square = page.locator(".episode-square").filter({ has: page.getByRole("link", { name: "The Man with Two Umbrellas" }) });
    await expect(square).toHaveCount(1);
    await expect(square.getByRole("link", { name: /Night Ferry/ })).toHaveAttribute("href", `/shows/${SHOW}`);
    await expect(square.getByRole("link", { name: /Fact check: 1 flag/ })).toHaveAttribute("href", `/episodes/${EPISODES[0]}#fact-check`);
    await expect(square.getByRole("img", { name: "NEON official" })).toBeVisible();
    const art = await square.locator(".episode-square-art").boundingBox();
    expect(Math.abs(art!.width - art!.height)).toBeLessThan(2);
    const play = square.getByRole("button", { name: "Play The Man with Two Umbrellas" });
    await play.focus();
    await play.press("Enter");
    const pause = square.getByRole("button", { name: "Pause The Man with Two Umbrellas" });
    await expect(pause).toBeVisible();
    await expect(page.getByRole("region", { name: "Now playing" })).toContainText("The Man with Two Umbrellas");
    await pause.press("Space");
    await expect(play).toBeVisible();
  } finally {
    local(`update shows set genres = '[]', is_official = 0 where id = '${SHOW}';
      update episodes set corrections = null where id = '${EPISODES[0]}';
      delete from episodes where show_id = '${PRESS_SHOW}' and id like 'genre-fixture-%';`);
  }
});

/** Bursts of hiss with quiet between them, one for each sentence: enough of a voice to line words up with. */
function voice(sentences: string[], rate = 8000) {
  const loud: number[] = [];
  for (const text of sentences) {
    for (let i = 0; i < text.length * 0.07 * rate; i++) loud.push(128 + Math.round(60 * Math.sin(i * 0.7) * Math.sin(i * 0.013)));
    for (let i = 0; i < 0.6 * rate; i++) loud.push(128);
  }
  const wav = silence(loud.length / rate, rate).subarray(0, 44);
  return Buffer.concat([wav, Buffer.from(loud)]);
}

test("a show's maker turns an episode into a clip, all on their own computer", async ({ page, baseURL }) => {
  test.setTimeout(150_000);
  const story = [
    "Every evening the same ferry left at nine.", "On March 3, 1998, someone left a pram on the car deck.", "It was locked, and it was empty.", "The crew asked every passenger twice.", "Nobody had seen who pushed it aboard!",
    "The captain wrote it down in the log.", "He gave it a line of its own.", "Why would you lock an empty pram?", "Odile has worked on boats for forty years, and she has never found an answer.", "The pram stayed in the lost property room until spring.", "Then one morning it was gone.", "The lock was still there.",
  ];
  local(`update episodes set script = '${story.join(" ")}', duration_seconds = null where id = '${EPISODES[1]}';`);
  await signIn(page, baseURL!);
  await page.route("**/api/episodes/*/audio**", (route) => route.fulfill({ body: voice(story), contentType: "audio/wav" }));
  await page.goto(`/episodes/${EPISODES[1]}`);
  await page.getByRole("button", { name: "Share The Empty Pram" }).click();
  await page.getByRole("link", { name: "Make a video clip" }).click();
  await expect(page).toHaveURL(new RegExp(`/episodes/${EPISODES[1]}/clip$`));
  await expect(page.getByRole("heading", { name: "Pick the best part" })).toBeVisible();
  await expect(page.locator(".clip-card").first()).toBeVisible();
  await expect(page.locator(".clip-card[aria-pressed=true]")).toHaveCount(1);
  expect(await fits(page)).toBe(true);
  await shot(page, "clip-pick", true);

  // Their own part: tap where it starts, tap where it ends.
  await page.getByRole("button", { name: "Choose my own part" }).click();
  const line = (words: RegExp) => page.locator(".clip-lines").getByRole("button", { name: words });
  await line(/Every evening the same ferry/).click();
  await line(/It was locked/).click();
  await expect(page.locator(".clip-lines [aria-pressed=true]")).toHaveCount(3);
  await shot(page, "clip-own", true);
  await page.getByRole("button", { name: "Make the clip" }).click();
  // The free Chromium here may come without a video maker. Then it has to say so.
  const ready = page.getByRole("heading", { name: "Your clip is ready" });
  await expect(ready.or(page.getByText("This browser can't make videos yet."))).toBeVisible({ timeout: 90_000 });
  if (await ready.isVisible()) {
    const seconds = () => page.locator("video.clip-video").evaluate((v: HTMLVideoElement) => v.duration);
    await expect.poll(seconds).toBeGreaterThan(8);
    await expect(page.getByRole("link", { name: /Download the video|Save to my phone/ })).toHaveAttribute("download", "the-empty-pram-clip.mp4");
  }
  await shot(page, "clip-made", true);
});
