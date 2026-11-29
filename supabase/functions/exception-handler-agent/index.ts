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

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  AnthropicApiError,
  callAnthropic,
  pickTerminal,
  type AnthropicMessage,
  type JsonObj,
} from "../_shared/anthropic.ts";
import {
  closeAgentRun,
  jsonResponse,
  openAgentRun,
  recordTurn,
  serviceClient,
} from "../_shared/supa.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;

const MODEL = "claude-sonnet-4-6";
const MAX_TURNS = 4;

const supa = serviceClient();

const TERMINALS = [
  "emit_remediation_plan",
  "reroute_corridor",
  "request_orchestrator_cycle",
  "escalate_to_human",
  "fail_exception",
] as const;

const TOOLS = [
  { name: "read_case_state", description: "Read full case state before deciding. Call first.", input_schema: { type: "object", properties: {}, required: [] } },
  { name: "emit_remediation_plan", description: "TERMINAL. A concrete fix exists. Records the plan and notifies the operator.", input_schema: { type: "object", properties: { plan: { type: "string" }, steps: { type: "array", items: { type: "string" } }, requires_customer_action: { type: "boolean" } }, required: ["plan", "steps"] } },
  { name: "reroute_corridor", description: "TERMINAL. The issue is a blocked route/cargo path; propose an alternate routing.", input_schema: { type: "object", properties: { reason: { type: "string" }, proposed_route: { type: "string" } }, required: ["reason", "proposed_route"] } },
  { name: "request_orchestrator_cycle", description: "TERMINAL. The case just needs the orchestrator to re-evaluate (e.g. new info arrived). Re-enqueue it.", input_schema: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"] } },
  { name: "escalate_to_human", description: "TERMINAL. No automated remediation; a human must intervene.", input_schema: { type: "object", properties: { reason: { type: "string" }, blocking_issue: { type: "string" } }, required: ["reason", "blocking_issue"] } },
  { name: "fail_exception", description: "TERMINAL. Could not compute a remediation. Logs and escalates.", input_schema: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"] } },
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

async function handleReadCaseState(caseRow: JsonObj): Promise<JsonObj> {
  const caseId = caseRow.id as string;
  const [ownerR, petR, latestAssessR, latestAuditR, recentRunsR, recentMsgsR] = await Promise.all([
    supa.from("owners").select("full_name, whatsapp_number").eq("id", caseRow.owner_id).maybeSingle(),
    caseRow.pet_id
      ? supa.from("pets").select("name, species, breed").eq("id", caseRow.pet_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supa.from("compliance_assessments").select("verdict, summary, requirements_missing, created_at").eq("case_id", caseId).is("superseded_by", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supa.from("audit_reviews").select("verdict, reasoning, created_at").eq("case_id", caseId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supa.from("agent_runs").select("agent_name, state, terminal_tool, completed_at").eq("case_id", caseId).order("started_at", { ascending: false }).limit(8),
    supa.from("agent_messages").select("from_agent, to_agent, subject, created_at").eq("case_id", caseId).order("created_at", { ascending: false }).limit(8),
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

async function executeTerminal(
  runId: string,
  caseId: string,
  terminalTool: string,
  payload: JsonObj,
  originalProblem: string,
  severity: string,
): Promise<JsonObj> {
  if (terminalTool === "request_orchestrator_cycle") {
    await supa.from("orchestrator_queue").insert({
      case_id: caseId,
      trigger_event: "exception_handler_reeval",
      trigger_ref: `exception:${runId}`,
      payload: { reason: payload.reason },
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
      subject: `Exception escalated: ${originalProblem.slice(0, 60)}`,
      payload: { ...payload, original_problem: originalProblem, severity },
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
      subject: `Remediation plan: ${originalProblem.slice(0, 60)}`,
      payload: { ...payload, original_problem: originalProblem, severity, terminal: terminalTool },
      source_run_id: runId,
    });
    return { ok: true, plan_recorded: true };
  }

  return { executed: false };
}

Deno.serve(async (req: Request) => {
  try {
    const body = await req.json();
    const caseId = body.case_id as string | undefined;
    const problem = (body.problem as string) ?? "unspecified exception";
    const severity = (body.severity as string) ?? "medium";
    const suggestedAction = (body.suggested_action as string) ?? null;
    const watchdogRunId = (body.watchdog_run_id as string) ?? null;
    if (!caseId) return jsonResponse({ error: "case_id required" }, 400);

    const { data: caseRow } = await supa.from("cases").select("*").eq("id", caseId).single();
    if (!caseRow) return jsonResponse({ error: "case_not_found" }, 404);
    if (caseRow.demo_mode) return jsonResponse({ status: "skipped", reason: "demo_mode" });

    const runId = await openAgentRun(supa, {
      caseId,
      agentName: "exception_handler",
      model: MODEL,
      triggeredBy: watchdogRunId ? `watchdog:${watchdogRunId}` : `signal:${severity}`,
    });
    if (!runId) return jsonResponse({ error: "run_insert_failed" }, 500);

    const messages: AnthropicMessage[] = [{
      role: "user",
      content: `Exception on this case.\nProblem: ${problem}\nSeverity: ${severity}\nSuggested action (from flagging agent): ${suggestedAction ?? "none"}\n\nBegin with read_case_state, then choose ONE terminal.`,
    }];

    let terminalTool: string | null = null;
    let terminalPayload: JsonObj | null = null;
    let terminalReason: string | null = null;
    let totalIn = 0, totalOut = 0, totalCost = 0, turnIdx = 0;

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      let result;
      try {
        result = await callAnthropic({
          apiKey: ANTHROPIC_API_KEY,
          model: MODEL,
          system: SYSTEM_PROMPT,
          tools: TOOLS,
          messages,
          maxTokens: 1536,
        });
      } catch (e) {
        const status = e instanceof AnthropicApiError ? e.status : 500;
        const detail = e instanceof AnthropicApiError ? e.detail : String(e);
        await closeAgentRun(supa, runId, {
          state: "failed",
          turnCount: turnIdx,
          inputTokens: totalIn,
          outputTokens: totalOut,
          costUsd: totalCost,
          errorMessage: `API ${status}: ${detail}`,
        });
        return jsonResponse({ error: "anthropic_api_error", detail }, 502);
      }

      totalIn += result.inputTokens;
      totalOut += result.outputTokens;
      totalCost += result.costUsd;

      await recordTurn(supa, {
        runId,
        turnIndex: turnIdx,
        kind: "assistant",
        content: result.content,
        stopReason: result.stopReason,
        toolCalls: result.toolUses,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        costUsd: result.costUsd,
        latencyMs: result.latencyMs,
      });
      messages.push({ role: "assistant", content: result.content });

      const terminalCall = pickTerminal(result.toolUses, TERMINALS);
      if (terminalCall) {
        terminalTool = terminalCall.name as string;
        terminalPayload = terminalCall.input as JsonObj;
        terminalReason = `agent_chose_${terminalTool}`;
        break;
      }
      if (result.stopReason !== "tool_use" || result.toolUses.length === 0) {
        terminalReason = `ended_without_terminal:${result.stopReason}`;
        break;
      }

      turnIdx += 1;
      const toolResults = await Promise.all(result.toolUses.map(async (tu) => ({
        type: "tool_result",
        tool_use_id: tu.id,
        content: JSON.stringify(
          tu.name === "read_case_state"
            ? await handleReadCaseState(caseRow)
            : { error: `unknown non-terminal tool: ${tu.name}` },
        ).slice(0, 8000),
      })));
      await recordTurn(supa, { runId, turnIndex: turnIdx, kind: "tool_result", content: toolResults });
      messages.push({ role: "user", content: toolResults });
      turnIdx += 1;
    }

    let terminalResult: JsonObj = { executed: false };
    if (terminalTool && terminalPayload) {
      terminalResult = await executeTerminal(runId, caseId, terminalTool, terminalPayload, problem, severity);
    }

    await closeAgentRun(supa, runId, {
      state: terminalTool ? "complete" : "failed_no_terminal",
      terminalTool,
      terminalReason,
      turnCount: turnIdx,
      inputTokens: totalIn,
      outputTokens: totalOut,
      costUsd: totalCost,
    });

    return jsonResponse({
      status: "ok",
      run_id: runId,
      terminal_tool: terminalTool,
      terminal_payload: terminalPayload,
      terminal_result: terminalResult,
      cost_usd: totalCost,
    });
  } catch (e) {
    return jsonResponse({ error: "exception_handler_unhandled", detail: String(e) }, 500);
  }
});
