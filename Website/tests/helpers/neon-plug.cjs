// The real lib/neon-plug.ts (with the real lib/mp3.ts), for tests that load
// a module with every other import stubbed. Outside Cloudflare it finds no
// bucket, so it adds no plug unless a test passes one in.
const { readFileSync } = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, requireFn) {
  const src = readFileSync(path.join(__dirname, "..", "..", "lib", file), "utf8");
  const compiled = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const out = {};
  new Function("require", "exports", compiled)(requireFn, out);
  return out;
}

const mp3 = load("mp3.ts", () => ({}));
const neonPlug = load("neon-plug.ts", (name) => {
  if (name === "@/lib/mp3") return mp3;
  if (name === "@/lib/audio-tools") return { audioTools: async () => null };
  return {};
});
module.exports = neonPlug;
module.exports.mp3 = mp3;
