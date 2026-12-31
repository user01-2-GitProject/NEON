const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readJson, pollRun, makeEpisodeAudio, waitingLine, offersPlans, plainFailure, ApiError } = require('../components/generation-client.ts');

test('rejects non-JSON and unsuccessful responses with a friendly message', async () => {
  await assert.rejects(readJson(new Response('<html>oops</html>', { status: 500, headers: { 'content-type': 'text/html' } }), 'test'), /Generation didn't finish/);
});

test('polls until done and failed terminal states', async () => {
  const makeFetcher = (states) => async () => new Response(JSON.stringify(states.shift()), { headers: { 'content-type': 'application/json' } });
  const noWait = async () => {};
  assert.equal((await pollRun('a', makeFetcher([{ status: 'running' }, { status: 'done' }]), noWait)).status, 'done');
  assert.equal((await pollRun('b', makeFetcher([{ status: 'failed', error: 'bad' }]), noWait)).error, 'bad');
});

test('keeps requesting audio chunks until the endpoint reports complete', async () => {
  const requests = [];
  const responses = [false, true];
  const fetcher = async (url, options) => {
    requests.push({ url, options });
    return new Response(JSON.stringify({ complete: responses.shift() }), { headers: { 'content-type': 'application/json' } });
  };

  await makeEpisodeAudio('episode-1', 'run-1', fetcher, async () => {});

  assert.equal(requests.length, 2);
  // Only the first ask may restart a recording that had stopped.
  const bodies = [{ runId: 'run-1', resume: true }, { runId: 'run-1' }];
  for (const [i, request] of requests.entries()) {
    assert.equal(request.url, '/api/episodes/episode-1/audio');
    assert.equal(request.options.method, 'POST');
    assert.deepEqual(JSON.parse(request.options.body), bodies[i]);
  }
});

test('an episode in line says its place, and never how long', async () => {
  assert.equal(waitingLine({ state: 'making' }), null);
  assert.equal(waitingLine({ state: 'waiting', waiting_for: 'turn', position: 4 }), "You're number 4 in line.");
  assert.equal(waitingLine({ state: 'waiting', waiting_for: 'turn', position: 1 }), "You're next in line.");
  assert.match(waitingLine({ state: 'waiting', waiting_for: 'free_ai', next_try_at: '2026-12-30T20:00:00Z' }), /free AI is busy.*try again at/);
  assert.match(waitingLine({ state: 'waiting', waiting_for: 'tomorrow', next_try_at: null }), /carries on tomorrow/);
  const states = [{ status: 'running', state: 'waiting', waiting_for: 'turn', position: 2 }, { status: 'running', state: 'making' }, { status: 'done', state: 'done' }];
  const seen = [];
  await pollRun('a', async () => new Response(JSON.stringify(states.shift()), { headers: { 'content-type': 'application/json' } }), async () => {}, (r) => seen.push(r.state));
  assert.deepEqual(seen, ['waiting', 'making']);
});

test('a failed episode says why in everyday words', () => {
  assert.equal(plainFailure("Couldn't look things up for this episode (the search came back empty)."), "NEON couldn't find the facts it needed for this episode just now.");
  assert.equal(plainFailure('Generation timed out'), 'It took too long, so NEON stopped.');
  // Its button there says Try again, so the message never names another one.
  assert.equal(plainFailure('The recording stopped. Press Make audio on the episode to carry on from where it got to.'), 'The recording stopped partway.');
  assert.equal(plainFailure(null), 'Something went wrong on our side.');
  assert.equal(plainFailure('The free AI was too busy.'), 'The free AI was too busy.');
});

test('a refusal keeps its code, and points to the plans only when a bigger one helps', async () => {
  const refuse = (body) => readJson(new Response(JSON.stringify(body), { status: 429, headers: { 'content-type': 'application/json' } }), 'test').catch((e) => e);
  const used = await refuse({ error: "You've made today's free episode.", code: 'standard_used' });
  assert.ok(used instanceof ApiError);
  assert.equal(used.message, "You've made today's free episode.");
  assert.equal(offersPlans(used), false);
  assert.equal(offersPlans(await refuse({ error: 'No premium here.', code: 'premium_plan' })), true);
});
