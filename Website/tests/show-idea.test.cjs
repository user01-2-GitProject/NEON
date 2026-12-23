const { test } = require("node:test");
const assert = require("node:assert/strict");
const { nameFromIdea, draftFromIdea } = require("../lib/show-idea.ts");
const { showCardProblems, showCardSpec } = require("../lib/show-card.ts");
const { coerceShowSpec, validateShowSpec } = require("../lib/show-spec.ts");

test("an idea becomes a plain show name", () => {
  for (const [idea, name] of [
    ["a podcast about retro games for dads", "Retro Games for Dads"],
    ["I want a daily show about DC sports, with scores first", "DC Sports"],
    ["The stories behind classic video games", "Stories Behind Classic Video Games"],
    ["Bedtime stories about space", "Bedtime Stories About Space"],
    ["make me something about the history of the Potomac river and its bridges", "History of the Potomac River"],
    ["podcast", "Podcast"],
    ["  ", ""],
    ["Anime", "Anime"],
  ]) assert.equal(nameFromIdea(idea), name, idea);
});

test("an idea and a name make a show the API accepts, with the idea in the writer's plan", () => {
  const idea = "Stories behind classic video games";
  const draft = draftFromIdea(idea, " Game Stories ");
  assert.deepEqual(showCardProblems(draft), []);
  const spec = coerceShowSpec(showCardSpec(draft, "America/Detroit"));
  assert.deepEqual(validateShowSpec(spec), []);
  assert.equal(spec.title, "Game Stories");
  assert.equal(spec.cadence, "manual");
  assert.match(spec.body, /## About the show\nStories behind classic video games/);
});
