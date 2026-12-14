// Audit — read-only watchdog. Re-runs over every other agent's recent output
// and flags citation gaps, deterministic/LLM disagreement, confidence floors,
// and SLA-breach risk. Posts findings to agent_messages for the orchestrator;
// never writes to case rows itself.
//
// Distinct from `auditor` (the Opus adversarial reviewer inside the compliance
// three-voice spine). This is the lightweight continuous watchdog.

import { type AgentDefinition, validateAgent } from "./types";

export const AUDIT_FINDING_CODES = [
  "citation_gap",
  "deterministic_disagreement",
  "low_confidence_extraction",
  "sla_breach_risk",
  "unverified_claim",
  "stale_assessment",
] as const;

export type AuditFindingCode = (typeof AUDIT_FINDING_CODES)[number];

export const AUDIT: AgentDefinition = validateAgent({
  name: "audit",
  type: "audit",
  model: "claude-haiku-4-5",
  user_facing_label: "Audit Watchdog",
  description:
    "Read-only quality watchdog. Flags citation gaps, deterministic/LLM disagreement, low-confidence extractions, and SLA risk; never writes to case rows.",
  prompt_path: "lib/prompts/audit.md",
  tools: [
    {
      name: "read_recent_runs",
      description:
        "Read the last N agent_runs rows for a case to sweep for quality flags.",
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
      name: "read_latest_assessment",
      description:
        "Read the latest compliance_assessment and its audit_review for a case.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_outbound_messages",
      description:
        "Read recent outbound comms_messages so citation coverage can be checked against cited_rules.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          limit: { type: "integer", minimum: 1, maximum: 20 },
        },
        required: ["case_id"],
      },
    },
    {
      name: "read_documents",
      description:
        "Read the case's documents with extraction_confidence so low-confidence extractions can be flagged.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "post_findings",
      description:
        "Terminal: write an audit finding set back to the orchestrator. An empty findings[] array means a clean sweep (equivalent to concur).",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          findings: {
            type: "array",
            items: {
              type: "object",
              properties: {
                code: { type: "string", enum: [...AUDIT_FINDING_CODES] },
                target_run_id: { type: "string" },
                summary: { type: "string" },
                severity: {
                  type: "string",
                  enum: ["blocker", "warning", "info"],
                },
              },
              required: ["code", "summary", "severity"],
            },
          },
        },
        required: ["case_id", "findings"],
      },
    },
  ],
  terminal_tools: ["post_findings"],
  budget: { max_turns: 4, max_input_tokens: 40_000 },
});
