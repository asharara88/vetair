// Audit — the per-case read-only watchdog. Runs after every other agent's
// terminal and flags four failure modes:
//   1. citation coverage < 100% (a customer-facing claim without a
//      requirement_code)
//   2. deterministic vs LLM disagreement on a factual matter
//   3. SLA breach risk against the case target_date
//   4. document extraction confidence < 0.95
// It writes findings back to the orchestrator queue; it never sends to the
// owner and never modifies case facts.
//
// NB: this is NOT the portfolio-level status watchdog edge function. That one
// (supabase/functions/status-watchdog-agent) sweeps all open cases for
// staleness. This one audits a single run's output.

import { type AgentDefinition, validateAgent } from "./types";

const FINDING_KINDS = [
  "missing_citation",
  "deterministic_disagreement",
  "sla_risk",
  "low_extraction_confidence",
] as const;

export const AUDIT: AgentDefinition = validateAgent({
  name: "audit",
  type: "audit",
  model: "claude-haiku-4-5",
  user_facing_label: "Audit Watchdog",
  description:
    "Per-case read-only watchdog. Runs after every terminal and flags missing citations, deterministic/LLM disagreement, SLA risk, and low document extraction confidence.",
  prompt_path: "lib/prompts/audit.md",
  tools: [
    {
      name: "read_run",
      description: "Read a single agent_runs row (the one being audited) including its terminal tool and output payload.",
      input_schema: {
        type: "object",
        properties: { run_id: { type: "string" } },
        required: ["run_id"],
      },
    },
    {
      name: "read_case",
      description: "Read the case row for SLA context (target_date, state, assessment_state).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_assessment",
      description: "Read the latest non-superseded compliance assessment to cross-check citations against cited_rules.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_deterministic_evaluations",
      description:
        "Read the deterministic engine's per-rule evaluations for this case. Compare against the LLM assessment to detect factual disagreements.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_documents",
      description: "Read documents attached to the case (with extraction_confidence) to flag low-confidence extractions.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "emit_findings",
      description:
        "Terminal: write audit findings. Empty findings[] means the run passed. Each finding names its kind and the subject of the complaint (a claim quote, a requirement_code, or a document_id).",
      input_schema: {
        type: "object",
        properties: {
          run_id: { type: "string" },
          case_id: { type: "string" },
          findings: {
            type: "array",
            items: {
              type: "object",
              properties: {
                kind: { type: "string", enum: [...FINDING_KINDS] },
                severity: { type: "string", enum: ["info", "warning", "block"] },
                subject: { type: "string" },
                detail: { type: "string" },
              },
              required: ["kind", "severity", "subject", "detail"],
            },
          },
        },
        required: ["run_id", "case_id", "findings"],
      },
    },
    {
      name: "pause_case",
      description:
        "Terminal: request the Orchestrator pause this case because a blocking finding was recorded. Rare — reserved for citation violations on an assessment already sent to the owner.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          findings: {
            type: "array",
            items: {
              type: "object",
              properties: {
                kind: { type: "string", enum: [...FINDING_KINDS] },
                subject: { type: "string" },
                detail: { type: "string" },
              },
              required: ["kind", "subject", "detail"],
            },
            minItems: 1,
          },
        },
        required: ["case_id", "reason", "findings"],
      },
    },
  ],
  terminal_tools: ["emit_findings", "pause_case"],
  budget: { max_turns: 4, max_input_tokens: 30_000 },
});

export const AUDIT_FINDING_KINDS = FINDING_KINDS;
