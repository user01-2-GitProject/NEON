import { embedChoice, embedCode } from "@/lib/share-links";
import { shareOrigin } from "@/lib/sharing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LINES = [92, 100, 84, 96, 70, 100, 88, 94, 60];

// The live preview on the page where people set up a player: a plain sample
// website running the very code they are about to copy. The page shows it in a
// frame and changes its address when a choice changes (docs/SHARE-CONTRACT.md).
// A drafted, hidden or switched-off show looks here the way it would out there.
export async function GET(req: Request) {
  const origin = shareOrigin(req);
  const choice = embedChoice(Object.fromEntries(new URL(req.url).searchParams));
  if (!choice) return new Response("Not found", { status: 404 });
  // data-preview: nothing is remembered from one look to the next.
  const code = embedCode(choice, "Preview", origin).html.replace("<script async", "<script async data-preview").replace(' loading="lazy"', "");
  const text = (from: number, to: number) => LINES.slice(from, to).map((w) => `<i style="width:${w}%"></i>`).join("");
  const inline = choice.form === "inline";
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Preview</title>
<style>
body{margin:0;background:#fff;color:#333;font:700 18px/1.3 Arial,sans-serif}
header,footer{padding:14px 20px;background:#eee}
footer{font-size:13px;font-weight:400}
main{max-width:760px;margin:auto;padding:20px}
i{display:block;height:11px;margin:0 0 12px;background:#e4e4e4}
iframe{margin:8px 0 20px}
</style>
<header>Your website</header>
<main><p>A page on your website</p>${text(0, 3)}${inline ? code : ""}${text(3, 9)}${text(0, 9)}</main>
<footer>The end of the page</footer>
${inline ? "" : code}
</html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      "Content-Security-Policy": `default-src 'none'; script-src ${origin}/widget.js; style-src 'unsafe-inline'; frame-src ${origin}/embed/; base-uri 'none'; form-action 'none'; frame-ancestors *`,
      "X-Robots-Tag": "noindex",
    },
  });
}
