export function GET() {
  return new Response("google-site-verification: google951da3ab6a76f288.html", {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
