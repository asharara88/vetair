// Shared Anthropic helpers for Vetair edge-function agents.
// Keep this tiny and model-agnostic. Pricing is the single source of truth —
// per-run cost math lives here so every agent reports in the same currency.

export const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
export const ANTHROPIC_VERSION = "2023-06-01";

// USD per million tokens. Mirrors Anthropic's public price sheet for the
// 4.x family we pin agents to. Haiku is listed for completeness even though
// most reasoning agents use Sonnet or Opus.
export const PRICING: Record<string, { input: number; output: number }> = {
  "claude-opus-4-7": { input: 15.0, output: 75.0 },
  "claude-sonnet-4-6": { input: 3.0, output: 15.0 },
  "claude-haiku-4-5": { input: 0.8, output: 4.0 },
};

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICING[model];
  if (!p) return 0;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}

export type JsonObj = Record<string, unknown>;

export interface AnthropicMessage {
  role: "user" | "assistant";
  content: unknown;
}

export interface AnthropicCallArgs {
  apiKey: string;
  model: string;
  system: string;
  messages: AnthropicMessage[];
  tools?: unknown[];
  maxTokens?: number;
}

export interface AnthropicCallResult {
  raw: JsonObj;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  stopReason: string | null;
  content: JsonObj[];
  toolUses: JsonObj[];
  latencyMs: number;
}

export async function callAnthropic(args: AnthropicCallArgs): Promise<AnthropicCallResult> {
  const t0 = Date.now();
  const resp = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": args.apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model: args.model,
      max_tokens: args.maxTokens ?? 1536,
      system: args.system,
      tools: args.tools,
      messages: args.messages,
    }),
  });
  const latencyMs = Date.now() - t0;
  if (!resp.ok) {
    const detail = await resp.text();
    throw new AnthropicApiError(resp.status, detail);
  }
  const body = await resp.json() as JsonObj;
  const content = (body.content as JsonObj[] | undefined) ?? [];
  const toolUses = content.filter((b) => b.type === "tool_use");
  const inputTokens = ((body.usage as JsonObj | undefined)?.input_tokens as number | undefined) ?? 0;
  const outputTokens = ((body.usage as JsonObj | undefined)?.output_tokens as number | undefined) ?? 0;
  return {
    raw: body,
    inputTokens,
    outputTokens,
    costUsd: costUsd(args.model, inputTokens, outputTokens),
    stopReason: (body.stop_reason as string | null | undefined) ?? null,
    content,
    toolUses,
    latencyMs,
  };
}

export class AnthropicApiError extends Error {
  constructor(public readonly status: number, public readonly detail: string) {
    super(`anthropic_api_error ${status}: ${detail}`);
    this.name = "AnthropicApiError";
  }
}

export function pickTerminal(toolUses: JsonObj[], terminalNames: readonly string[]): JsonObj | null {
  return toolUses.find((t) => terminalNames.includes(t.name as string)) ?? null;
}
