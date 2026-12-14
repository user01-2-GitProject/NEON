const test = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { initial, valid, maxBytes } = require("../lib/live-studio.ts");

const asset = { kind: "Prop", name: "DJ's 🎙", image: "data:image/png;base64,iVBORw0KGgo=" };
const item = { ...initial.items[2], name: asset.name };
const studio = {
  backdrop: "Night",
  library: [asset, { kind: "Backdrop", name: "Night", image: "data:image/webp;base64,UklGRg==" }],
  items: [item],
};

test("accepts defaults and custom assets, rejects missing or wrong-kind references", () => {
  assert.equal(valid(initial), true);
  assert.equal(valid(studio), true);
  for (const patch of [
    { backdrop: asset.name },
    { backdrop: "unknown" },
    { library: [studio.library[1]] },
    { items: [{ ...item, kind: "Screen" }] },
    { items: [{ ...item, kind: "Backdrop", name: "Night" }] },
  ])
    assert.equal(valid({ ...studio, ...patch }), false);
});

test("malformed structures and inherited keys fail without throwing", () => {
  for (const value of [
    null,
    undefined,
    {},
    [],
    { ...initial, library: {} },
    { ...initial, items: null },
    { ...initial, library: [null] },
    { ...initial, items: [null] },
  ]) {
    assert.equal(valid(value), false);
  }
  for (const kind of ["__proto__", "constructor", "toString", ["Prop"], null]) {
    assert.equal(valid({ ...initial, library: [{ ...asset, kind }] }), false);
    assert.equal(valid({ ...initial, items: [{ ...item, kind, name: "Microphone" }] }), false);
  }
});

test("rejects duplicate, reserved and invalid asset names", () => {
  assert.equal(valid({ ...initial, library: [asset, asset] }), false);
  for (const name of ["Microphone", "   ", null, 42, "a".repeat(49)]) {
    assert.equal(valid({ ...initial, library: [{ ...asset, name }] }), false);
  }
  assert.equal(valid({ ...initial, library: [{ ...asset, name: "a".repeat(48) }] }), true);
});

const acceptsImage = (image) => valid({ ...initial, library: [{ ...asset, image }] });
test("rejects active content, external URLs and invalid data URI syntax", () => {
  for (const image of [
    null,
    "javascript:alert(1)",
    "https://example.org/a.png",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:image/png;base64,",
    asset.image + '"><script>',
    "data:image/png;base64,AA=A",
  ])
    assert.equal(acceptsImage(image), false);
});

test("rejects malformed base64 length and excessive padding", () => {
  assert.deepEqual(
    ["A", "A===", "AAAA===="].map((s) => acceptsImage("data:image/png;base64," + s)),
    [false, false, false],
  );
});

test("collection limits are inclusive and the route byte budget is 1.5 MB", () => {
  assert.equal(maxBytes, 1_500_000);
  const library = Array.from({ length: 64 }, (_, i) => ({ ...asset, name: String(i) }));
  const items = Array(24).fill(initial.items[0]);
  assert.equal(valid({ ...initial, library, items }), true);
  assert.equal(valid({ ...initial, library: [...library, asset] }), false);
  assert.equal(valid({ ...initial, items: [...items, items[0]] }), false);
});

for (const [key, low, high] of [
  ["x", 4, 96],
  ["y", 5, 95],
  ["size", 50, 180],
]) {
  test(key + " requires finite numbers within inclusive bounds", () => {
    const accepts = (value) => valid({ ...studio, items: [{ ...item, [key]: value }] });
    for (const value of [low, high]) assert.equal(accepts(value), true);
    for (const value of [low - 0.1, high + 0.1, NaN, Infinity, null, undefined, String(low)]) {
      assert.equal(accepts(value), false);
    }
  });
}

const migration = readFileSync(join(__dirname, "../db/d1/0010_live_studio.sql"), "utf8");
function database(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(migration);
  return db;
}

test("migration seeds one row and enforces singleton and non-null constraints", (t) => {
  const db = database(t);
  assert.deepEqual(
    db
      .prepare("SELECT * FROM live_studio")
      .all()
      .map((row) => ({ ...row })),
    [{ id: 1, revision: 0, document: "null" }],
  );
  assert.throws(() => db.exec("INSERT INTO live_studio VALUES (2,0,'null')"), /CHECK constraint/);
  for (const column of ["revision", "document"]) {
    assert.throws(() => db.exec("UPDATE live_studio SET " + column + " = NULL"), /NOT NULL/);
  }
});

test("conditional saves round-trip JSON, survive migration replay and reject stale revisions", (t) => {
  const db = database(t);
  const read = db.prepare("SELECT revision, document FROM live_studio WHERE id = 1");
  // Mirror the route's optimistic update. SQLite does not enforce revisions itself.
  const save = db.prepare(`UPDATE live_studio SET document = ?, revision = revision + 1
    WHERE id = 1 AND revision = ? RETURNING revision`);
  const first = read.get();
  const second = read.get();
  assert.equal(save.get(JSON.stringify(studio), first.revision).revision, 1);
  db.exec(migration);
  assert.equal(save.get(JSON.stringify(initial), second.revision), undefined);
  const saved = read.get();
  assert.equal(saved.revision, 1);
  assert.deepEqual(JSON.parse(saved.document), studio);
  assert.equal(save.get(JSON.stringify(initial), saved.revision).revision, 2);
  assert.deepEqual(JSON.parse(read.get().document), initial);
});

test("saved shots preserve the same validation as the active set", () => {
  const scene = {
    backdrop: "Skyline",
    items: initial.items,
    desk: "Walnut",
    zoom: 120,
    light: "Golden hour",
  };
  const shot = { title: "Interview", scene };
  assert.equal(valid({ ...initial, scenes: [shot] }), true);
  for (const patch of [
    { desk: "missing" },
    { zoom: NaN },
    { zoom: 161 },
    { light: "missing" },
    { headline: "x".repeat(81) },
    { lowerThird: 2 },
    { items: [{ ...item, kind: "Prop" }] },
    { items: [{ ...initial.items[0], hidden: "false" }] },
  ]) {
    assert.equal(valid({ ...initial, scenes: [{ title: "saved", scene: { ...scene, ...patch } }] }), false);
  }
  assert.equal(valid({ ...initial, scenes: [shot, shot] }), false);
  assert.equal(
    valid({ ...initial, scenes: Array.from({ length: 13 }, (_, i) => ({ ...shot, title: String(i) })) }),
    false,
  );
});
