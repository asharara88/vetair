// Audit — read-only citation + consistency watchdog.
// Runs async after every outbound message and every assessment emit. Flags:
//   - Citation coverage <100% (every factual claim must cite a requirement_code)
//   - Deterministic vs LLM disagreement on a shared rule
//   - SLA risk (silence inside a tightening window)
//   - Low document extraction confidence (<0.95)
// It never dispatches work — it only posts findings. The orchestrator decides.

import { type AgentDefinition, validateAgent } from "./types";

export const AUDIT: AgentDefinition = validateAgent({
  name: "audit",
  type: "audit",
  model: "claude-haiku-4-5",
  user_facing_label: "Audit",
  description:
    "Read-only watchdog. Scans every outbound claim for 100% citation coverage and flags deterministic/LLM disagreement.",
  prompt_path: "lib/prompts/audit.md",
  tools: [
    {
      name: "read_recent_outbound",
      description:
        "Read the last N outbound messages for a case along with their cited_rules arrays.",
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
      name: "read_assessments",
      description: "Read the latest compliance assessment and auditor review for a case.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_deterministic_evaluations",
      description:
        "Read the deterministic evaluator output for every rule in the case's rule set.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_document_confidence",
      description:
        "Read extraction_confidence for every document on the case, so sub-threshold extractions can be flagged.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "emit_findings",
      description:
        "Terminal: write the audit findings for this case. `findings` may be empty (clean). Each finding names a category, a brief and a severity.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          findings: {
            type: "array",
            items: {
              type: "object",
              properties: {
                category: {
                  type: "string",
                  enum: [
                    "citation_missing",
                    "citation_invalid",
                    "deterministic_disagreement",
                    "sla_risk",
                    "low_extraction_confidence",
                  ],
                },
                severity: { type: "string", enum: ["info", "warn", "block"] },
                brief: { type: "string" },
                evidence_ref: {
                  type: "string",
                  description:
                    "Row id this finding points at (message id, assessment id, document id, …)",
                },
              },
              required: ["category", "severity", "brief"],
            },
          },
        },
        required: ["case_id", "findings"],
      },
    },
  ],
  terminal_tools: ["emit_findings"],
  budget: { max_turns: 4, max_input_tokens: 30_000 },
});
