const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveViewAs } = require("../lib/view-as.ts");

test("owners can view as admin, free user or subscriber", () => {
  assert.deepEqual(resolveViewAs("owner", true, undefined), { viewAs: "admin", role: "owner", realRole: "owner", plan: "admin" });
  assert.equal(resolveViewAs("owner", true, "free").role, "member");
  assert.equal(resolveViewAs("owner", true, "subscriber").plan, "subscriber");
  assert.equal(resolveViewAs("owner", true, "bogus").viewAs, "admin");
});

test("non-owners can't switch into admin", () => {
  assert.equal(resolveViewAs("member", true, "admin").role, "member");
  assert.equal(resolveViewAs(null, true, "subscriber").plan, "free");
});

test("unapproved owners see the member view and can't switch", () => {
  // Mobile and email-code sign-ins leave owner_approved at its false default.
  assert.deepEqual(resolveViewAs("owner", false, "admin"), { viewAs: "free", role: "member", realRole: "owner", plan: "free" });
  assert.equal(resolveViewAs("owner", false, "subscriber").plan, "free");
  assert.equal(resolveViewAs("owner", undefined, "admin").role, "member");
});
