// Audit — read-only watchdog that scans every other agent's output for
// the four classes of defect listed in AGENT.md §2.3:
//   1. citation coverage <100% (unbacked customer-facing claim)
//   2. deterministic vs LLM disagreement
//   3. SLA breach risk
//   4. document extraction confidence <0.95
// Audit never dispatches work; it reports to the orchestrator, which can
// pause a case mid-flow.

import { type AgentDefinition, validateAgent } from "./types";

const FINDING_TYPES = [
  "citation_coverage",
  "deterministic_mismatch",
  "sla_breach_risk",
  "low_extraction_confidence",
  "unbacked_outbound_claim",
  "budget_exhaustion_risk",
] as const;

const SEVERITIES = ["info", "warn", "block"] as const;

export const AUDIT: AgentDefinition = validateAgent({
  name: "audit",
  type: "audit",
  model: "claude-haiku-4-5",
  user_facing_label: "Audit Watchdog",
  description:
    "Read-only watchdog. Scans every agent's output for unbacked claims, deterministic mismatches, SLA breach risk, and low extraction confidence. Flags; never dispatches.",
  prompt_path: "lib/prompts/audit.md",
  tools: [
    {
      name: "read_recent_runs",
      description: "Read the last N agent_runs for a case — one row per reasoning loop.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          limit: { type: "integer", minimum: 1, maximum: 50 },
        },
        required: ["case_id"],
      },
    },
    {
      name: "read_assessment",
      description: "Read the most recent compliance assessment (verdict + cited_rules + requirements_missing).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_deterministic_evaluations",
      description: "Read the deterministic engine's per-rule output for the case.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_outbound",
      description: "Read the last N outbound comms for the case so the auditor can check every factual claim against cited_rules.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          limit: { type: "integer", minimum: 1, maximum: 30 },
        },
        required: ["case_id"],
      },
    },
    {
      name: "read_documents",
      description: "Read documents linked to the case so the auditor can check extraction_confidence.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_case_budget",
      description: "Read the case's budget counters (invocations_used, tokens_used, dissent_rounds_used).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "emit_audit_report",
      description:
        "Terminal: write the full audit report. `findings` may be empty for a clean pass. `blocks_progression=true` halts the orchestrator on the next dispatch cycle.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          findings: {
            type: "array",
            items: {
              type: "object",
              properties: {
                finding_type: { type: "string", enum: [...FINDING_TYPES] },
                severity: { type: "string", enum: [...SEVERITIES] },
                detail: { type: "string" },
                agent_run_id: {
                  type: "string",
                  description: "The run that triggered the finding, if attributable.",
                },
                requirement_code: {
                  type: "string",
                  description: "The rule involved, if applicable.",
                },
                document_id: {
                  type: "string",
                  description: "The document involved, if applicable.",
                },
              },
              required: ["finding_type", "severity", "detail"],
            },
          },
          blocks_progression: {
            type: "boolean",
            description: "True when at least one `block`-severity finding is present.",
          },
        },
        required: ["case_id", "findings", "blocks_progression"],
      },
    },
  ],
  terminal_tools: ["emit_audit_report"],
  budget: { max_turns: 4, max_input_tokens: 40_000 },
});
