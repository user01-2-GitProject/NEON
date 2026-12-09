// Clicks through every screen of the web build in preview mode and saves a
// screenshot of each. Run: npm run smoke:web (needs Playwright + Chromium).
const { chromium } = require('playwright');
const OUT = process.env.SMOKE_OUT || 'smoke-shots';
const URL = process.env.SMOKE_URL || 'http://localhost:8081/';
require('fs').mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 }); p.setDefaultTimeout(8000);
  const errors = [];
  p.on('pageerror', e => errors.push('pageerror: ' + e.message + ' @ ' + (e.stack||'').split('\n').slice(1,4).join(' | ')));
  p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const inView = async (loc) => { const n = await loc.count(); for (let i = 0; i < n; i++) { const bb = await loc.nth(i).boundingBox(); if (bb && bb.y >= 0 && bb.y + bb.height <= 915 && bb.x >= 0 && bb.x < 412) return loc.nth(i); } for (let i = 0; i < n; i++) { const bb = await loc.nth(i).boundingBox(); if (bb && bb.x >= 0 && bb.x < 412) { await loc.nth(i).scrollIntoViewIfNeeded().catch(() => {}); const bb2 = await loc.nth(i).boundingBox(); if (bb2 && bb2.y >= 0 && bb2.y + bb2.height <= 915) return loc.nth(i); } } const boxes = []; for (let i = 0; i < n; i++) boxes.push(JSON.stringify(await loc.nth(i).boundingBox())); throw new Error('none in view (' + n + ' matches) ' + boxes.join(' ')); };
  const tap = async (loc) => { const t = await inView(loc); const bb = await t.boundingBox(); await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); };
  const seen = async (loc) => { const end = Date.now() + 8000; while (Date.now() < end) { try { return await inView(loc); } catch {} await p.waitForTimeout(250); } return inView(loc); };
  const shot = async n => { await p.waitForTimeout(800); await p.screenshot({ path: `${OUT}/${n}.png` }); console.log('shot', n); };
  let failed = 0;
  const step = async (name, fn) => { const before = errors.length; try { await fn(); console.log('OK', name); } catch (e) { failed++; console.log('FAIL', name, e.message.split('\n')[0]); } if (errors.length > before) console.log('  new errors:', errors.slice(before)); };
  await p.goto(URL, { timeout: 20000 }).catch(e=>console.log('goto fail', e.message));
  await step('login', async () => { await p.getByText('Continue with Google').waitFor({ timeout: 20000 }); await shot('01-login'); });
  await step('enter preview', async () => { await p.getByText('Preview the app without signing in').click(); await p.getByText('PREVIEW').first().waitFor({ timeout: 10000 }); await shot('02-home'); });
  await step('search tab', async () => { await p.getByRole('tab', { name: 'Search' }).click(); await p.getByText('Garage Robotics Hour').waitFor(); await shot('03-browse'); });
  await step('show page', async () => { await tap(p.getByText('The market close, explained after the bell.')); await seen(p.getByText('Earnings season, without the jargon')); await shot('04-show'); });
  await step('play episode', async () => { await tap(p.getByText('Earnings season, without the jargon')); await seen(p.getByLabel('Open now playing')); await shot('05-playing'); });
  await step('now playing', async () => { await tap(p.getByLabel('Open now playing')); await tap(await seen(p.getByLabel(/Playback speed/))); await seen(p.getByText('1.25x')); await shot('06-now-playing'); });
  await step('live tab', async () => { await tap(p.getByRole('tab', { name: 'LIVE' })); await seen(p.getByText('NEON Live: the morning desk')); await shot('07-live-list'); });
  await step('live room', async () => { await tap(p.getByText('NEON Live: the morning desk')); await seen(p.getByLabel('Listen live')); });
  await step('join + chat', async () => {
    await (await seen(p.getByLabel('Display name'))).fill('Jimmy');
    await tap(p.getByText('Join', { exact: true }));

    await seen(p.getByText(/Joined as Jimmy/));
    const chat = await seen(p.getByPlaceholder(/Say something/)); await chat.scrollIntoViewIfNeeded(); await chat.fill('Hello from the smoke test');
    await (await seen(p.getByText('Send chat', { exact: true }))).click();
    await p.getByText('Hello from the smoke test').first().waitFor();
  });
  await step('listen', async () => { await (await seen(p.getByLabel('Listen live'))).scrollIntoViewIfNeeded(); await tap(p.getByLabel('Listen live')); await seen(p.getByLabel('Stop listening')); await shot('08-live-room'); });
  await step('library', async () => { await tap(p.getByRole('tab', { name: 'Library' })); await seen(p.getByText(/Nothing downloaded yet/)); await shot('09-library'); });
  await step('create', async () => { await tap(p.getByRole('tab', { name: 'Create' })); await seen(p.getByText("You haven't made a show yet.")); await shot('10-create'); });
  // The in-app show creator: six questions, review, first episode, play.
  // Its forms scroll under the mini-player, so these use Playwright's own
  // click (scrolls the element clear and waits until it can be clicked).
  const press = async (loc) => { const l = loc.first(); await l.waitFor(); await l.scrollIntoViewIfNeeded(); await l.click(); };
  await step('creator questions', async () => {
    await press(p.getByLabel('Make a new show'));
    await (await seen(p.getByLabel('Show name'))).fill('Garage Robots Weekly'); await shot('13-create-q1');
    await press(p.getByLabel('Next')); await press(await seen(p.getByLabel('History'))); await shot('14-create-q2');
    await press(p.getByLabel('Next')); await (await seen(p.getByLabel("What it's about"))).fill('One weekend robot build, start to finish, every week.');
    await press(p.getByLabel('Save draft')); await seen(p.getByText(/Draft saved/)); await shot('13b-create-saved');
    await press(p.getByLabel('Next')); await (await seen(p.getByLabel("Who it's for"))).fill('Tinkerers and their kids');
    await press(p.getByLabel('Next')); await seen(p.getByLabel('Host Arthur')); await shot('15-create-host');
    await press(p.getByLabel('Next')); await press(await seen(p.getByLabel('Once a week'))); await shot('16-create-schedule');
    await press(p.getByLabel('Next')); await seen(p.getByText('Ready to make it?')); await shot('17-create-review');
  });
  await step('creator first episode', async () => {
    await press(p.getByLabel('Create show'));
    await seen(p.getByText('Writing the script')); await shot('18-create-progress');
    await seen(p.getByText('Your episode is ready.')); await seen(p.getByLabel('Add episode art')); await shot('19-create-ready');
    await press(p.getByLabel('Play it')); await seen(p.getByLabel(/Playback speed/));
  });
  await step('creator list + generate confirm', async () => {
    await press(p.getByRole('tab', { name: 'Create' })); await seen(p.getByText(/Latest: Garage Robots Weekly/));
    await press(p.getByLabel('Generate now for Garage Robots Weekly')); await seen(p.getByText(/episodes left today/)); await shot('20-create-confirm');
    await press(p.getByLabel('Yes, make it')); await press(await seen(p.getByLabel('Cancel episode')));
    await press(await seen(p.getByLabel('Yes, cancel'))); await seen(p.getByText(/Cancelled\. Nothing was published/)); await shot('21-create-cancelled');
  });
  await step('show settings', async () => {
    await press(p.getByLabel('Back to my shows'));
    await press(await seen(p.getByLabel('Settings for Garage Robots Weekly')));
    await seen(p.getByText('Show settings')); await press(p.getByLabel('Host 1 voice Jack')); await press(p.getByLabel('Every day'));
    await shot('23-show-settings');
    await press(p.getByLabel('Save changes')); await seen(p.getByText(/Saved\. New episodes use these settings/));
    await press(p.getByLabel('Done')); await seen(p.getByText(/New episodes: Every day/));
  });
  await step('profile', async () => { await tap(p.getByLabel('Profile', { exact: true })); await seen(p.getByText('Preview mode')); await shot('11-profile'); });
  await step('neon plus', async () => { await tap(p.getByLabel('NEON Glow', { exact: true })); await seen(p.getByText(/Purchases are off in preview mode/)); await shot('22-plus'); await p.goBack(); await seen(p.getByText('Preview mode')); });
  await step('settings', async () => { await tap(p.getByLabel('Settings', { exact: true })); await seen(p.getByText('Appearance')); await shot('12-settings'); });
  await step('home again', async () => { await tap(p.getByRole('tab', { name: 'Home' })); await seen(p.getByText('PREVIEW')); });
  console.log('ERRORS', JSON.stringify([...new Set(errors)].slice(0, 15), null, 1));
  await b.close();
  if (failed || errors.length) process.exit(1);
})();
