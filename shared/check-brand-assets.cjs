// CI check: brand image asset hashes must match between Website and MobileApp.
// Exit 1 if any file differs or is missing on either side.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const dirs = [
  path.join(root, "Website", "public", "brand"),
  path.join(root, "MobileApp", "assets", "brand"),
];

function hashFile(p) {
  const buf = fs.readFileSync(p);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort();
}

const sets = dirs.map(listFiles);
const all = [...new Set([...sets[0], ...sets[1]])].sort();
let failed = false;
for (const f of all) {
  const present = sets.map((s) => s.includes(f));
  if (!present[0] || !present[1]) {
    console.error(`MISSING: ${f} (website=${present[0]}, mobile=${present[1]})`);
    failed = true;
    continue;
  }
  const h0 = hashFile(path.join(dirs[0], f));
  const h1 = hashFile(path.join(dirs[1], f));
  if (h0 !== h1) {
    console.error(`MISMATCH: ${f}\n  website: ${h0}\n  mobile:  ${h1}`);
    failed = true;
  } else {
    console.log(`OK: ${f}`);
  }
}
if (failed) {
  process.exit(1);
}
console.log("Brand assets in sync.");