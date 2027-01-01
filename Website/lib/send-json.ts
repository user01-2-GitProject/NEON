/** One request from a settings button: the answer, or a throw with words to show. */
export async function sendJson<T = Record<string, unknown>>(url: string, method: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch {
    throw new Error("That didn't go through. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again in a minute.");
  return data;
}
export const wordsOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again in a minute.");
