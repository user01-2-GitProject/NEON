// GPT-6 Luna (the site's default model) runs at high reasoning effort.
// OpenRouter counts thinking against max_tokens and gives "high" about 80% of
// it, so the limit is five times the visible answer. Thinking is slow too, so
// these calls get longer than the usual 60 seconds.
const thinksHard = (model: string) => /^openai\/gpt-6-luna/.test(model);

export function modelOptions(model: string, visibleTokens: number): { max_tokens: number; reasoning?: { effort: "high" } } {
  return thinksHard(model)
    ? { max_tokens: Math.max(visibleTokens * 5, 16_000), reasoning: { effort: "high" } }
    : { max_tokens: visibleTokens };
}

/** Undefined keeps the caller's normal timeout. */
export function modelTimeoutMs(model: string): number | undefined {
  return thinksHard(model) || model.endsWith(":free") ? 180_000 : undefined;
}
