// The real lib/neon-plug.ts, for tests that load lib/generate.ts with every
// other import stubbed. The plug has no imports of its own.
const { readFileSync } = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const src = readFileSync(path.join(__dirname, "..", "..", "lib", "neon-plug.ts"), "utf8");
const compiled = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const neonPlug = {};
new Function("require", "exports", compiled)(() => ({}), neonPlug);
module.exports = neonPlug;
