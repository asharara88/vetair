// Shared Supabase client + agent_runs lifecycle helpers.
// Every registry-gated agent follows the same open/close contract on
// agent_runs; keeping that contract in one place avoids drift between agents.

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

export type JsonObj = Record<string, unknown>;

export function serviceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface OpenRunArgs {
  caseId: string | null;
  agentName: string;
  model: string;
  triggeredBy: string;
}

export async function openAgentRun(
  supa: SupabaseClient,
  { caseId, agentName, model, triggeredBy }: OpenRunArgs,
): Promise<string | null> {
  const { data } = await supa.from("agent_runs").insert({
    case_id: caseId,
    agent_name: agentName,
    model,
    triggered_by: triggeredBy,
    state: "running",
    turn_count: 0,
    total_input_tokens: 0,
    total_output_tokens: 0,
    total_cost_usd: 0,
  }).select("id").single();
  return (data?.id as string | undefined) ?? null;
}

export interface CloseRunArgs {
  state: "complete" | "failed" | "failed_no_terminal";
  terminalTool?: string | null;
  terminalReason?: string | null;
  turnCount: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  errorMessage?: string | null;
}

export async function closeAgentRun(
  supa: SupabaseClient,
  runId: string | null,
  args: CloseRunArgs,
): Promise<void> {
  if (!runId) return;
  await supa.from("agent_runs").update({
    state: args.state,
    terminal_tool: args.terminalTool ?? null,
    terminal_reason: args.terminalReason ?? null,
    turn_count: args.turnCount,
    total_input_tokens: args.inputTokens,
    total_output_tokens: args.outputTokens,
    total_cost_usd: args.costUsd,
    error_message: args.errorMessage ?? null,
    completed_at: new Date().toISOString(),
  }).eq("id", runId);
}

export interface TurnRecord {
  runId: string;
  turnIndex: number;
  kind: "assistant" | "tool_result";
  content: unknown;
  stopReason?: string | null;
  toolCalls?: unknown;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  latencyMs?: number;
}

export async function recordTurn(supa: SupabaseClient, turn: TurnRecord): Promise<void> {
  await supa.from("agent_turns").insert({
    run_id: turn.runId,
    turn_index: turn.turnIndex,
    kind: turn.kind,
    content: turn.content,
    stop_reason: turn.stopReason ?? null,
    tool_calls: turn.toolCalls ?? null,
    input_tokens: turn.inputTokens ?? null,
    output_tokens: turn.outputTokens ?? null,
    cost_usd: turn.costUsd ?? null,
    latency_ms: turn.latencyMs ?? null,
  });
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// Fire-and-forget POST to another edge function; swallows all errors so a
// caller can dispatch without blocking its own loop on downstream health.
export async function fireAndForget(url: string, body: JsonObj, timeoutMs = 2000): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    // intentional — fire-and-forget
  } finally {
    clearTimeout(timer);
  }
}
