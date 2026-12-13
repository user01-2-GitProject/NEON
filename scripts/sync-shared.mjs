import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { brand, themes } = JSON.parse(readFileSync(join(root, "shared/brand.json"), "utf8"));

const vars = (name) => {
  const t = themes[name];
  const rows = {
    "--cream": brand.cream, "--brand-gold": brand.softGold, "--navy": brand.navy,
    "--bg": t.bg, "--panel": t.card, "--panel-2": t.panel2, "--border": t.border,
    "--hairline": t.hairline, "--text": t.text, "--heading": t.heading,
    "--muted": t.muted, "--accent": t.accent, "--accent-2": t.accent,
    "--on-accent": t.onAccent, "--gold-ink": t.goldInk,
    "--show-title-color": t.goldInk, "--episode-title-color": t.heading,
    "--description-color": name === "light" ? brand.slate : "#A9BCD0",
    "--danger": t.danger, "--warn-border": t.hairline,
  };
  return Object.entries(rows).map(([k, v]) => `  ${k}: ${v};`).join("\n");
};
writeFileSync(join(root, "Website/app/tokens.generated.css"),
  `:root[data-theme="light"] {\n${vars("light")}\n}\n:root[data-theme="dark"] {\n${vars("dark")}\n}\n`);

for (const dest of ["Website/public/brand", "MobileApp/assets/brand"]) {
  mkdirSync(join(root, dest), { recursive: true });
  cpSync(join(root, "shared/brand"), join(root, dest), { recursive: true });
}
