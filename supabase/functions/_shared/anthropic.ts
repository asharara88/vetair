// Shared Anthropic cost accounting for Vetair edge agents.
// Folders beginning with `_` are not deployed as functions by `supabase functions deploy`
// but can be imported by sibling functions. Keeping the price table here means
// a model price bump touches one file, not every edge function.

export const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
export const ANTHROPIC_VERSION = "2023-06-01";

// Prices in USD per 1M input/output tokens. Keep in sync with Anthropic pricing.
export const MODEL_PRICING: Record<string, { in: number; out: number }> = {
  "claude-opus-4-7":    { in: 15.0, out: 75.0 },
  "claude-sonnet-4-6":  { in:  3.0, out: 15.0 },
  "claude-sonnet-4-5":  { in:  3.0, out: 15.0 },
  "claude-haiku-4-5":   { in:  0.8, out:  4.0 },
};

const FALLBACK_PRICE = { in: 3.0, out: 15.0 };

export function priceFor(model: string): { in: number; out: number } {
  return MODEL_PRICING[model] ?? FALLBACK_PRICE;
}

export function computeCost(model: string, inTokens: number, outTokens: number): number {
  const p = priceFor(model);
  return (inTokens * p.in + outTokens * p.out) / 1_000_000;
}
