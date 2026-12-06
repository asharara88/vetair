// Shared agent_runs / agent_turns helpers for Vetair edge functions.
// Centralizes the lifecycle writes the two execution agents duplicated.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import type { AnthropicContentBlock, JsonObj } from "./anthropic.ts";

export interface OpenRunArgs {
  case_id: string | null;
  agent_name: string;
  model: string;
  triggered_by: string;
}

export async function openAgentRun(
  supa: SupabaseClient,
  args: OpenRunArgs,
): Promise<string | undefined> {
  const { data } = await supa.from("agent_runs").insert({
    case_id: args.case_id,
    agent_name: args.agent_name,
    model: args.model,
    triggered_by: args.triggered_by,
    state: "running",
    turn_count: 0,
    total_input_tokens: 0,
    total_output_tokens: 0,
    total_cost_usd: 0,
  }).select("id").single();
  return data?.id as string | undefined;
}

export interface CloseRunArgs {
  state: string;
  terminal_tool: string | null;
  terminal_reason: string | null;
  turn_count: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_cost_usd: number;
  error_message?: string | null;
}

export async function closeAgentRun(
  supa: SupabaseClient,
  runId: string | undefined,
  args: CloseRunArgs,
): Promise<void> {
  if (!runId) return;
  await supa.from("agent_runs").update({
    state: args.state,
    terminal_tool: args.terminal_tool,
    terminal_reason: args.terminal_reason,
    turn_count: args.turn_count,
    total_input_tokens: args.total_input_tokens,
    total_output_tokens: args.total_output_tokens,
    total_cost_usd: args.total_cost_usd,
    error_message: args.error_message ?? null,
    completed_at: new Date().toISOString(),
  }).eq("id", runId);
}

export interface AssistantTurnArgs {
  run_id: string;
  turn_index: number;
  stop_reason: string | null;
  content: AnthropicContentBlock[];
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  latency_ms: number;
}

export async function logAssistantTurn(
  supa: SupabaseClient,
  args: AssistantTurnArgs,
): Promise<void> {
  await supa.from("agent_turns").insert({
    run_id: args.run_id,
    turn_index: args.turn_index,
    kind: "assistant",
    stop_reason: args.stop_reason,
    content: args.content,
    tool_calls: args.content.filter((b) => b.type === "tool_use"),
    input_tokens: args.input_tokens,
    output_tokens: args.output_tokens,
    cost_usd: args.cost_usd,
    latency_ms: args.latency_ms,
  });
}

export async function logToolResultTurn(
  supa: SupabaseClient,
  runId: string,
  turnIndex: number,
  content: JsonObj[],
): Promise<void> {
  await supa.from("agent_turns").insert({
    run_id: runId,
    turn_index: turnIndex,
    kind: "tool_result",
    content,
  });
}
