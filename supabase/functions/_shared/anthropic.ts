// Shared Anthropic client for Vetair edge functions (Deno).
// Centralizes the fetch call, pricing math, and tool-use terminal detection
// that status-watchdog-agent and exception-handler-agent were duplicating.
//
// Pricing is per 1M tokens, taken from Anthropic's published rates for the
// model families we use. Values are deliberate placeholders — adjust in one
// place when pricing changes.

export type JsonObj = Record<string, unknown>;

export type ModelFamily = "opus" | "sonnet" | "haiku";

export interface ModelPricing {
  input_per_m_usd: number;
  output_per_m_usd: number;
}

export const MODEL_PRICING: Record<ModelFamily, ModelPricing> = {
  opus:   { input_per_m_usd: 15.0, output_per_m_usd: 75.0 },
  sonnet: { input_per_m_usd: 3.0,  output_per_m_usd: 15.0 },
  haiku:  { input_per_m_usd: 0.8,  output_per_m_usd: 4.0  },
};

export function modelFamilyOf(model: string): ModelFamily {
  if (model.includes("opus")) return "opus";
  if (model.includes("haiku")) return "haiku";
  return "sonnet";
}

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = MODEL_PRICING[modelFamilyOf(model)];
  return (inputTokens * p.input_per_m_usd + outputTokens * p.output_per_m_usd) / 1_000_000;
}

export interface AnthropicToolDef {
  name: string;
  description: string;
  input_schema: JsonObj;
}

export interface AnthropicContentBlock {
  type: string;
  [k: string]: unknown;
}

export interface AnthropicMessage {
  role: "user" | "assistant";
  content: string | AnthropicContentBlock[];
}

export interface AnthropicCallArgs {
  apiKey: string;
  model: string;
  system: string;
  tools?: AnthropicToolDef[];
  messages: AnthropicMessage[];
  maxTokens?: number;
}

export interface AnthropicCallResult {
  content: AnthropicContentBlock[];
  stop_reason: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  latency_ms: number;
}

export class AnthropicError extends Error {
  constructor(public readonly status: number, public readonly detail: string) {
    super(`anthropic_api_error ${status}: ${detail}`);
    this.name = "AnthropicError";
  }
}

export async function callAnthropic(args: AnthropicCallArgs): Promise<AnthropicCallResult> {
  const { apiKey, model, system, tools, messages, maxTokens = 1536 } = args;
  const t0 = Date.now();
  const body: JsonObj = { model, max_tokens: maxTokens, system, messages };
  if (tools && tools.length > 0) body.tools = tools;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });
  const latency_ms = Date.now() - t0;
  if (!res.ok) throw new AnthropicError(res.status, await res.text());

  const data = await res.json() as {
    content?: AnthropicContentBlock[];
    stop_reason?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const input_tokens = data.usage?.input_tokens ?? 0;
  const output_tokens = data.usage?.output_tokens ?? 0;

  return {
    content: data.content ?? [],
    stop_reason: data.stop_reason ?? null,
    input_tokens,
    output_tokens,
    cost_usd: costUsd(model, input_tokens, output_tokens),
    latency_ms,
  };
}

// Pull the first tool_use block whose name is in the given terminal set.
export function findTerminalToolUse(
  content: AnthropicContentBlock[],
  terminals: readonly string[],
): { name: string; input: JsonObj; id?: string } | null {
  for (const block of content) {
    if (block.type !== "tool_use") continue;
    const name = block.name as string | undefined;
    if (!name) continue;
    if (terminals.includes(name)) {
      return { name, input: (block.input as JsonObj) ?? {}, id: block.id as string | undefined };
    }
  }
  return null;
}

// All tool_use blocks, in order.
export function toolUseBlocks(content: AnthropicContentBlock[]): { id: string; name: string; input: JsonObj }[] {
  const out: { id: string; name: string; input: JsonObj }[] = [];
  for (const block of content) {
    if (block.type !== "tool_use") continue;
    out.push({
      id: (block.id as string) ?? "",
      name: (block.name as string) ?? "",
      input: (block.input as JsonObj) ?? {},
    });
  }
  return out;
}
