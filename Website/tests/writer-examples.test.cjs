const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const lib = require("../lib/writer-examples.ts");
const { isStaffPath, isCreatorPath } = require("../lib/api-tokens.ts");

const say = (names, turns = 20) => Array.from({ length: turns }, (_, i) => `${names[i % names.length]}: Well that is ${i} more things than either of us said there would be`).join("\n");
const form = ({ title = "Ten", hosts = ["Bram, ticket man, loves gossip", "Odile, runs the counter, hates gossip"], dynamic = "He starts rumors and she corrects him", script = say(["Bram", "Odile"]) } = {}) =>
  `Title: ${title}\nAbout: A night ferry\nHosts:\n${hosts.join("\n")}\nDynamic: ${dynamic}\nNotes:\n- Short lines land.\nScript:\n${script}\n`;

test("the example in the guide is in the form it describes", () => {
  const doc = readFileSync("docs/WRITER-EXAMPLES.md", "utf8");
  const shown = /```\n([\s\S]+?)```/.exec(doc)[1];
  const { example, problems } = lib.readExample(shown);
  // It's cut short to fit the page, and that's the only thing wrong with it.
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^The script is \d+ words/);
  assert.deepEqual(example.hosts.map((h) => h.name), ["Bram", "Odile"]);
  assert.equal(example.notes.length, 2);
  assert.equal(example.title, "Nine, no, ten");
});

test("a bad example is refused in words its author can use", () => {
  assert.deepEqual(lib.readExample(form()).problems, []);
  assert.deepEqual(lib.readExample(form({ hosts: ["Mo, a night guard"], script: "It was a long quiet night on the third floor again. ".repeat(20) })).problems, []);
  const wrong = [
    [form({ script: "Bram: Hi" }), /1?\d words/],
    [form({ script: `${say(["Bram", "Odile"])}\nand then nobody` }), /starts with a host's name/],
    [form({ script: say(["Bram"]) }), /Odile never speaks/],
    [form({ script: `${say(["Bram", "Odile"])}\nBram: (laughs) no` }), /stage directions/],
    [form({ hosts: ["Bram", "Odile, x"] }), /Say who Bram is/],
    [form().replace("Script:", ""), /Script: has to be/],
    ["", /Title: is missing/],
  ];
  for (const [text, why] of wrong) assert.match(lib.readExample(text).problems.join(" "), why);
});

const ex = (o) => lib.readExample(form(o)).example;
const GOSSIP = ex({ title: "Gossip" });
const TEACHER = ex({ title: "Teacher", hosts: ["Ida, retired welder and stubborn teacher", "Kit, her nephew, trusts videos"], dynamic: "She lets him be wrong then hands him the right tool", script: say(["Ida", "Kit"]) });
const ALONE = ex({ title: "Alone", hosts: ["Mo, a night guard"], dynamic: "Talks as if you are the only one awake", script: "It was a long quiet night on the third floor again. ".repeat(20) });
const guide = (people) => `Hosts: A, B\n\n## About the show\nGossip gossip rumors ferry\n\n## How each host talks\n### A\n${people}\n\n## Between the hosts\n- x`;

test("a show gets the examples whose people are most like its own", () => {
  const all = [GOSSIP, TEACHER, ALONE];
  assert.equal(lib.pickExamples(all, guide("A retired welder who lets her nephew be wrong"), 2)[0].title, "Teacher", "matched on the hosts, not the subject");
  assert.equal(lib.pickExamples(all, guide("Starts rumors about everyone, gets corrected"), 2)[0].title, "Gossip");
  assert.deepEqual(lib.pickExamples(all, guide("Quiet"), 1).map((e) => e.title), ["Alone"], "one voice alone never learns from a pair");
  assert.equal(lib.pickExamples([ALONE], guide("x"), 2).length, 0);
  assert.ok(lib.pickExamples(Array(9).fill(GOSSIP), guide("rumors gossip corrects"), 2).length <= 2);
  assert.equal(lib.exampleRules([]), "");
  assert.match(lib.exampleRules([GOSSIP]), /Never use their names, subject, jokes or lines/);
});

test("no examples, a broken one or no database leaves the episode as it was", async () => {
  const show = { style_guide: guide("rumors"), hosts: [{}, {}] };
  const db = (rows) => async () => rows;
  assert.equal(await lib.examplesFor(db([]), show), "");
  assert.equal(await lib.examplesFor(async () => { throw new Error("down"); }, show), "");
  assert.equal(await lib.examplesFor(db([{ key: "writer_example:a", value: "nope" }, { key: "writer_example:b", value: JSON.stringify({ on: true, text: "Title: x" }) }]), show), "");
  const row = (on) => ({ key: "writer_example:gossip", value: JSON.stringify({ on, text: form() }) });
  assert.equal(await lib.examplesFor(db([row(false)]), show), "", "switched off");
  assert.match(await lib.examplesFor(db([row(true)]), show), /ANOTHER SHOW: A night ferry/);
});

function route({ role = "staff", rows = [] } = {}) {
  const writes = [];
  const sql = async (strings, ...values) => { if (/insert into app_settings/.test(strings.join("?"))) { writes.push(values); return []; } return rows; };
  const modules = {
    "next/server": { NextResponse: class extends Response {} },
    "@/lib/auth": { runsShows: (c) => c.role === "staff" || c.role === "owner" },
    "@/lib/db": { sql },
    "@/lib/require-caller": { requireCaller: async () => ({ role }) },
    "@/lib/writer-examples": lib,
  };
  const compiled = ts.transpileModule(readFileSync("app/api/writer-examples/[id]/route.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => { if (!(name in modules)) throw new Error(`unexpected import ${name}`); return modules[name]; }, exports);
  return { writes, put: (id, body) => exports.PUT(new Request("https://app.test/x", { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) }) };
}

test("staff add, replace and switch off examples; members can't, and nothing is deleted", async () => {
  const add = route();
  assert.equal((await add.put("ferry-gossip", { text: form() })).status, 200);
  assert.equal(add.writes[0][0], "writer_example:ferry-gossip");
  assert.equal(JSON.parse(add.writes[0][1]).on, true);

  const off = route({ rows: [{ key: "writer_example:ferry-gossip", value: JSON.stringify({ on: true, text: form() }) }] });
  assert.equal((await off.put("ferry-gossip", { on: false })).status, 200);
  assert.deepEqual(JSON.parse(off.writes[0][1]), { on: false, text: form().trim() });

  for (const [opts, id, body, status] of [[{ role: "member" }, "a-b", { text: form() }, 403], [{}, "../x", { text: form() }, 400], [{}, "a-b", { text: "Title: x" }, 400], [{}, "a-b", {}, 400]]) {
    const r = route(opts);
    assert.equal((await r.put(id, body)).status, status);
    assert.equal(r.writes.length, 0);
  }
  assert.equal(isStaffPath("/api/writer-examples/ferry-gossip", "PUT"), true);
  assert.equal(isStaffPath("/api/writer-examples/ferry-gossip", "DELETE"), false);
  assert.equal(isCreatorPath("/api/writer-examples/ferry-gossip", "PUT"), false);
});
