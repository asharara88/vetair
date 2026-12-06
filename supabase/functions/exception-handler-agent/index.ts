// Vetair · exception-handler-agent v2
// Fired on signal (from status_watchdog, or any agent that hits an exception).
// Computes a remediation path for a case-level problem and routes it:
//   - reroute_corridor / reschedule  → notification to operator with a concrete plan
//   - request_orchestrator_cycle     → re-enqueue the case so the orchestrator re-evaluates
//   - escalate_to_human              → hand off, stop automated handling
//   - fail_exception                 → could not compute a remediation; log + escalate
//
// Follows orchestrator v9 conventions: agent_runs row per invocation, agent_turns
// logging, agent_messages coordination, demo_mode skip, terminal-tool pattern,
// fail-soft. Registry contract terminal_tools: emit_remediation_plan,
// escalate_to_human, reroute_corridor, fail_exception.
//
// v2 — extracted shared Anthropic + agent_runs helpers to ../_shared/.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  AnthropicError,
  callAnthropic,
  findTerminalToolUse,
  toolUseBlocks,
  type JsonObj,
} from "../_shared/anthropic.ts";
import {
  closeAgentRun,
  logAssistantTurn,
  logToolResultTurn,
  openAgentRun,
} from "../_shared/agent-run.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const MODEL = "claude-sonnet-4-6";
const MAX_TURNS = 4;
const TOOL_RESULT_MAX_CHARS = 8000;

const supa = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const TERMINAL_TOOLS = [
  "emit_remediation_plan",
  "reroute_corridor",
  "request_orchestrator_cycle",
  "escalate_to_human",
  "fail_exception",
] as const;

const TOOLS = [
  {
    name: "read_case_state",
    description: "Read full case state before deciding. Call first.",
    input_schema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "emit_remediation_plan",
    description: "TERMINAL. A concrete fix exists. Records the plan and notifies the operator.",
    input_schema: {
      type: "object",
      properties: {
        plan: { type: "string" },
        steps: { type: "array", items: { type: "string" } },
        requires_customer_action: { type: "boolean" },
      },
      required: ["plan", "steps"],
    },
  },
  {
    name: "reroute_corridor",
    description: "TERMINAL. The issue is a blocked route/cargo path; propose an alternate routing.",
    input_schema: {
      type: "object",
      properties: {
        reason: { type: "string" },
        proposed_route: { type: "string" },
      },
      required: ["reason", "proposed_route"],
    },
  },
  {
    name: "request_orchestrator_cycle",
    description:
      "TERMINAL. The case just needs the orchestrator to re-evaluate (e.g. new info arrived). Re-enqueue it.",
    input_schema: {
      type: "object",
      properties: { reason: { type: "string" } },
      required: ["reason"],
    },
  },
  {
    name: "escalate_to_human",
    description: "TERMINAL. No automated remediation; a human must intervene.",
    input_schema: {
      type: "object",
      properties: {
        reason: { type: "string" },
        blocking_issue: { type: "string" },
      },
      required: ["reason", "blocking_issue"],
    },
  },
  {
    name: "fail_exception",
    description: "TERMINAL. Could not compute a remediation. Logs and escalates.",
    input_schema: {
      type: "object",
      properties: { reason: { type: "string" } },
      required: ["reason"],
    },
  },
];

const SYSTEM_PROMPT = `You are the Exception Handler for Vetair, a pet relocation Multi-Agent System.

A case has hit an exception — flagged by the status watchdog or another agent. You receive the problem statement and severity. Read the case state, then compute the best remediation and choose ONE terminal tool.

PRINCIPLES:
 - Prefer the least-disruptive fix. If the case just needs re-evaluation because info arrived, request_orchestrator_cycle. If the customer simply went quiet, a remediation plan to chase them beats escalation.
 - reroute_corridor only for genuine route/cargo blockages (embargo, cancelled flight, no cargo space).
 - escalate_to_human when money, legal liability, or animal welfare is at stake and no safe automated path exists.
 - During the concierge phase, many "fixes" are a human action (Ahmed or Mohamed books/calls/files). Emit a clear remediation plan listing those concrete steps — that IS the product right now.
 - Never invent capabilities. If a real external system (Stripe, cargo API, MOCCAE portal) is needed but not yet integrated, the remediation plan should name the manual step the operator must take.

Be concrete and terse. Output steps a human can act on today.`;

interface ExceptionBody {
  case_id?: string;
  problem?: string;
  severity?: string;
  suggested_action?: string;
  watchdog_run_id?: string;
}

async function readCaseState(caseRow: JsonObj): Promise<JsonObj> {
  const caseId = caseRow.id as string;
  const [ownerR, petR, latestAssessR, latestAuditR, recentRunsR, recentMsgsR] = await Promise.all([
    supa.from("owners").select("full_name, whatsapp_number").eq("id", caseRow.owner_id).maybeSingle(),
    caseRow.pet_id
      ? supa.from("pets").select("name, species, breed").eq("id", caseRow.pet_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supa.from("compliance_assessments")
      .select("verdict, summary, requirements_missing, created_at")
      .eq("case_id", caseId).is("superseded_by", null)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supa.from("audit_reviews")
      .select("verdict, reasoning, created_at")
      .eq("case_id", caseId)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supa.from("agent_runs")
      .select("agent_name, state, terminal_tool, completed_at")
      .eq("case_id", caseId)
      .order("started_at", { ascending: false }).limit(8),
    supa.from("agent_messages")
      .select("from_agent, to_agent, subject, created_at")
      .eq("case_id", caseId)
      .order("created_at", { ascending: false }).limit(8),
  ]);
  return {
    case: {
      id: caseRow.id,
      case_number: caseRow.case_number,
      corridor: `${caseRow.origin_country}->${caseRow.destination_country}`,
      state: caseRow.state,
      assessment_state: caseRow.assessment_state,
      target_date: caseRow.target_date,
      updated_at: caseRow.updated_at,
    },
    owner: ownerR.data,
    pet: petR.data,
    latest_assessment: latestAssessR.data,
    latest_audit: latestAuditR.data,
    recent_runs: recentRunsR.data ?? [],
    recent_messages: recentMsgsR.data ?? [],
  };
}

async function handleTool(name: string, _input: JsonObj, caseRow: JsonObj): Promise<JsonObj> {
  if (name === "read_case_state") return readCaseState(caseRow);
  return { error: `unknown non-terminal tool: ${name}` };
}

async function executeTerminal(
  caseId: string,
  runId: string,
  problem: string,
  severity: string,
  terminalTool: string,
  terminalPayload: JsonObj | null,
): Promise<JsonObj> {
  if (terminalTool === "request_orchestrator_cycle") {
    await supa.from("orchestrator_queue").insert({
      case_id: caseId,
      trigger_event: "exception_handler_reeval",
      trigger_ref: `exception:${runId}`,
      payload: { reason: terminalPayload?.reason },
      state: "pending",
    });
    return { ok: true, re_enqueued: true };
  }
  if (terminalTool === "escalate_to_human" || terminalTool === "fail_exception") {
    await supa.from("cases").update({ assessment_state: "escalated_to_human" }).eq("id", caseId);
    await supa.from("agent_messages").insert({
      case_id: caseId,
      from_agent: "exception_handler",
      to_agent: "human_operator",
      message_type: "notification",
      subject: `Exception escalated: ${problem.slice(0, 60)}`,
      payload: { ...terminalPayload, original_problem: problem, severity },
      source_run_id: runId,
    });
    return { ok: true, escalated: true };
  }
  if (terminalTool === "emit_remediation_plan" || terminalTool === "reroute_corridor") {
    await supa.from("agent_messages").insert({
      case_id: caseId,
      from_agent: "exception_handler",
      to_agent: "human_operator",
      message_type: "notification",
      subject: `Remediation plan: ${problem.slice(0, 60)}`,
      payload: { ...terminalPayload, original_problem: problem, severity, terminal: terminalTool },
      source_run_id: runId,
    });
    return { ok: true, plan_recorded: true };
  }
  return { executed: false };
}

Deno.serve(async (req: Request) => {
  try {
    const body = await req.json() as ExceptionBody;
    const caseId = body.case_id;
    const problem = body.problem ?? "unspecified exception";
    const severity = body.severity ?? "medium";
    const suggestedAction = body.suggested_action ?? null;
    const watchdogRunId = body.watchdog_run_id ?? null;
    if (!caseId) {
      return new Response(JSON.stringify({ error: "case_id required" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    const { data: caseRow } = await supa.from("cases").select("*").eq("id", caseId).single();
    if (!caseRow) {
      return new Response(JSON.stringify({ error: "case_not_found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    }
    if (caseRow.demo_mode) {
      return new Response(JSON.stringify({ status: "skipped", reason: "demo_mode" }), {
        headers: { "content-type": "application/json" },
      });
    }

    const runId = await openAgentRun(supa, {
      case_id: caseId,
      agent_name: "exception_handler",
      model: MODEL,
      triggered_by: watchdogRunId ? `watchdog:${watchdogRunId}` : `signal:${severity}`,
    });
    if (!runId) {
      return new Response(JSON.stringify({ error: "run_insert_failed" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    }

    const messages: { role: "user" | "assistant"; content: unknown }[] = [{
      role: "user",
      content:
        `Exception on this case.\nProblem: ${problem}\nSeverity: ${severity}\nSuggested action (from flagging agent): ${suggestedAction ?? "none"}\n\nBegin with read_case_state, then choose ONE terminal.`,
    }];

    let terminalTool: string | null = null;
    let terminalPayload: JsonObj | null = null;
    let terminalReason: string | null = null;
    let totalIn = 0, totalOut = 0, totalCost = 0, turnIdx = 0;

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      let resp;
      try {
        resp = await callAnthropic({
          apiKey: ANTHROPIC_API_KEY,
          model: MODEL,
          system: SYSTEM_PROMPT,
          tools: TOOLS,
          maxTokens: 1536,
          messages: messages as never,
        });
      } catch (e) {
        if (e instanceof AnthropicError) {
          await closeAgentRun(supa, runId, {
            state: "failed",
            terminal_tool: null,
            terminal_reason: `api_${e.status}`,
            turn_count: turnIdx,
            total_input_tokens: totalIn,
            total_output_tokens: totalOut,
            total_cost_usd: totalCost,
            error_message: `API ${e.status}: ${e.detail}`,
          });
          return new Response(
            JSON.stringify({ error: "anthropic_api_error", detail: e.detail }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }
        throw e;
      }

      totalIn += resp.input_tokens;
      totalOut += resp.output_tokens;
      totalCost += resp.cost_usd;

      await logAssistantTurn(supa, {
        run_id: runId,
        turn_index: turnIdx,
        stop_reason: resp.stop_reason,
        content: resp.content,
        input_tokens: resp.input_tokens,
        output_tokens: resp.output_tokens,
        cost_usd: resp.cost_usd,
        latency_ms: resp.latency_ms,
      });
      messages.push({ role: "assistant", content: resp.content });

      const terminalCall = findTerminalToolUse(resp.content, TERMINAL_TOOLS);
      if (terminalCall) {
        terminalTool = terminalCall.name;
        terminalPayload = terminalCall.input;
        terminalReason = `agent_chose_${terminalTool}`;
        break;
      }

      const toolUses = toolUseBlocks(resp.content);
      if (resp.stop_reason !== "tool_use" || toolUses.length === 0) {
        terminalReason = `ended_without_terminal:${resp.stop_reason}`;
        break;
      }
      turnIdx += 1;

      const toolResults = await Promise.all(
        toolUses.map(async (tu) => ({
          type: "tool_result",
          tool_use_id: tu.id,
          content: JSON.stringify(await handleTool(tu.name, tu.input, caseRow))
            .slice(0, TOOL_RESULT_MAX_CHARS),
        })),
      );
      await logToolResultTurn(supa, runId, turnIdx, toolResults as JsonObj[]);
      messages.push({ role: "user", content: toolResults });
      turnIdx += 1;
    }

    const terminalResult = terminalTool
      ? await executeTerminal(caseId, runId, problem, severity, terminalTool, terminalPayload)
      : { executed: false };

    await closeAgentRun(supa, runId, {
      state: terminalTool ? "complete" : "failed_no_terminal",
      terminal_tool: terminalTool,
      terminal_reason: terminalReason,
      turn_count: turnIdx,
      total_input_tokens: totalIn,
      total_output_tokens: totalOut,
      total_cost_usd: totalCost,
    });

    return new Response(
      JSON.stringify({
        status: "ok",
        run_id: runId,
        terminal_tool: terminalTool,
        terminal_payload: terminalPayload,
        terminal_result: terminalResult,
        cost_usd: totalCost,
      }),
      { headers: { "content-type": "application/json" } },
    );
  } catch (e) {
    return new Response(
      JSON.stringify({ error: "exception_handler_unhandled", detail: String(e) }),
      { status: 500, headers: { "content-type": "application/json" } },
    );
  }
});
