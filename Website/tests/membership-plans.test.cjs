const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULT_MEMBERSHIPS, changeMembershipConfig, parseMembershipConfig, priceLabel, STRIPE_TIERS } = require("../lib/membership-plans.ts");

test("nothing is switched on until someone does it, and every show gets one free episode a day", () => {
  const { live, onSale, premiumOpen, voicesOpen, plans } = parseMembershipConfig(null);
  assert.deepEqual({ live, onSale, premiumOpen, voicesOpen }, { live: false, onSale: false, premiumOpen: false, voicesOpen: false });
  assert.deepEqual(Object.values(plans).map((p) => p.standardPerDay), [1, 1, 1, 1]);
  assert.deepEqual(Object.values(plans).map((p) => priceLabel(p.cents)), ["Free", "$4.99", "$9.99", "$19.99"]);
  assert.deepEqual(Object.values(plans).map((p) => [p.shows, p.maxMinutes]), [[3, 15], [5, 30], [15, 45], [50, 45]]);
  assert.deepEqual(Object.values(plans).map((p) => [p.premiumEpisodes, p.voiceMinutes]), [[0, 0], [10, 0], [25, 0], [30, 600]]);
  assert.deepEqual(Object.values(plans).map((p) => p.sold), [true, true, true, false], "Network waits for its cloned voices");
  const { creditOpen, voiceServices } = parseMembershipConfig(null);
  assert.equal(creditOpen, false);
  assert.ok(Object.values(voiceServices).every((s) => s.priceMicros === 0), "prices are set in Settings, not in public code");
  assert.deepEqual(Object.values(STRIPE_TIERS).map((s) => s.lookupKey), ["neon_creator_monthly", "neon_producer_monthly", "neon_network_monthly"]);
});

test("a change keeps everything it doesn't name, and later changes add up", () => {
  const one = changeMembershipConfig(null, { plans: { creator: { cents: 599 } } });
  assert.equal(one.config.plans.creator.cents, 599);
  assert.equal(one.config.plans.creator.shows, 5);
  const two = changeMembershipConfig(one.value, { premiumUnit: "minutes", plans: { creator: { shows: 6 } } });
  assert.deepEqual([two.config.plans.creator.cents, two.config.plans.creator.shows, two.config.premiumUnit], [599, 6, "minutes"]);
  // Only what was set is stored, so new defaults still reach everything else.
  assert.deepEqual(JSON.parse(two.value), { premiumUnit: "minutes", plans: { creator: { cents: 599, shows: 6 } } });
});

test("a wrong setting is refused by name, and a broken stored one counts as not set", () => {
  const bad = (patch) => changeMembershipConfig(null, patch).error;
  assert.match(bad({ live: "yes" }), /live needs to be true or false/);
  assert.match(bad({ plans: { gold: {} } }), /gold isn't a plan/);
  assert.match(bad({ plans: { creator: { cents: 4.99 } } }), /creator cents/);
  assert.match(bad({ plans: { listener: { cents: 100 } } }), /stay free/);
  assert.match(bad({ plans: { network: { cents: 0 } } }), /Network needs a price/);
  assert.match(bad({ timeZone: "Mars/Base" }), /isn't a time zone/);
  assert.match(bad({ constructor: 1 }), /isn't a setting/);
  assert.match(bad(null), /Send the settings/);
  // The free list can never hold a model that costs money.
  assert.match(bad({ freeModels: ["deepseek/deepseek-v4.1-flash"] }), /each ending in :free/);
  assert.deepEqual(parseMembershipConfig("{nope"), DEFAULT_MEMBERSHIPS);
  assert.equal(parseMembershipConfig('{"live":true,"freeAtOnce":-4}').freeAtOnce, 2);
  assert.equal(parseMembershipConfig('{"live":true,"freeAtOnce":-4}').live, true);
});
