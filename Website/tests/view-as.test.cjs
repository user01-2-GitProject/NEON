const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveViewAs } = require("../lib/view-as.ts");

test("owners can view as admin, free user or subscriber", () => {
  assert.deepEqual(resolveViewAs("owner", undefined), { viewAs: "admin", role: "owner", realRole: "owner", plan: "admin" });
  assert.equal(resolveViewAs("owner", "free").role, "member");
  assert.equal(resolveViewAs("owner", "subscriber").plan, "subscriber");
  assert.equal(resolveViewAs("owner", "bogus").viewAs, "admin");
});

test("non-owners can't switch into admin", () => {
  assert.equal(resolveViewAs("member", "admin").role, "member");
  assert.equal(resolveViewAs(null, "subscriber").plan, "free");
});
