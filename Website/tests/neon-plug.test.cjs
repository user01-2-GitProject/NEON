const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const compiled = ts.transpileModule(readFileSync("lib/neon-plug.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const mod = {};
new Function("require", "exports", compiled)(() => ({}), mod);
const { withNeonPlug, plugOpenLine, plugCloseLine } = mod;

test("a one-host script opens and closes with the NEON plug", () => {
  const out = withNeonPlug("Today we talk about rain.", { title: "Weather Talk", hosts: [{ name: "Narrator", voice: "x" }] });
  assert.equal(
    out,
    "This is Weather Talk on NEON, the Needlessly Engineered Online Network.\n\nToday we talk about rain.\n\nThis has been Weather Talk on NEON, the Needlessly Engineered Online Network.",
  );
});

test("a two-host script gets labeled plug lines: first host opens, second closes", () => {
  const out = withNeonPlug("Sonny: Hi.\nCoach: Hey.", { title: "District Daily Dose", hosts: [{ name: "Sonny" }, { name: "Coach" }] });
  const lines = out.split("\n");
  assert.equal(lines[0], `Sonny: ${plugOpenLine("District Daily Dose")}`);
  assert.equal(lines[lines.length - 1], `Coach: ${plugCloseLine("District Daily Dose")}`);
  assert.equal(lines.length, 4);
});

test("running it twice never doubles the plug", () => {
  const show = { title: "5W Global News", hosts: null };
  const once = withNeonPlug("News.", show);
  assert.equal(withNeonPlug(once, show), once);
});

test("no hosts and an empty script still carry both plug lines", () => {
  const out = withNeonPlug("", { title: "  Odd   Title " });
  assert.equal(out, `${plugOpenLine("Odd Title")}\n\n${plugCloseLine("Odd Title")}`);
});

test("the writer is told not to write its own plug, and generate.ts always adds it", () => {
  const claude = readFileSync("lib/claude.ts", "utf8");
  assert.ok(claude.includes(mod.PLUG_WRITER_RULE.slice(2, 60)), "claude.ts tells the writer the plug is automatic");
  const gen = readFileSync("lib/generate.ts", "utf8");
  assert.match(gen, /result = \{ \.\.\.result, script: withNeonPlug\(result\.script, show\) \};/);
});
