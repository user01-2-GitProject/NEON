export function normaliseTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\bfour\b/g, "4")
    .replace(/[^a-z0-9 ]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
