// Watchdog — read-only observer that runs asynchronously across every other
// agent's output. Enforces citation coverage, flags deterministic vs LLM
// disagreement, SLA breach risk, and low-confidence extractions. It never
// writes to the case domain — only to audit_findings.
// Named `watchdog` (not `audit`) so it does not collide with the compliance
// Auditor (`auditor`) that sits in the three-voice spine.

import { type AgentDefinition, validateAgent } from "./types";

export const WATCHDOG: AgentDefinition = validateAgent({
  name: "watchdog",
  type: "watchdog",
  model: "claude-haiku-4-5",
  user_facing_label: "Watchdog",
  description:
    "Read-only observer. Flags missing citations, deterministic/LLM disagreement, SLA breach risk, and low-confidence extractions without ever mutating case state.",
  prompt_path: "lib/prompts/watchdog.md",
  tools: [
    {
      name: "read_recent_runs",
      description:
        "Read the last N agent_runs for a case so you can scan terminal outputs for citation drift and dissent patterns.",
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
      name: "read_country_rules",
      description:
        "Read the authoritative country_rules set for the case corridor + species. Required to verify that requirement_codes cited by other agents are not invented.",
      input_schema: {
        type: "object",
        properties: {
          origin: { type: "string" },
          destination: { type: "string" },
          species: { type: "string" },
        },
        required: ["origin", "destination", "species"],
      },
    },
    {
      name: "read_assessment",
      description:
        "Read the latest compliance assessment (verdict, summary, cited_rules, requirements_missing).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_outbound_messages",
      description:
        "Read recent outbound comms_messages on the case so you can check every factual claim traces back to a cited rule.",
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
      description:
        "Read documents + extracted_fields so you can flag extraction_confidence < 0.95.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_deterministic_evaluations",
      description:
        "Read the deterministic evaluations table so you can compare TS verdicts against the Compliance agent's verdict.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "flag_issue",
      description:
        "Terminal: emit one or more audit findings. Each finding has a category and severity. Writes to audit_findings; the orchestrator may pause the case on severity >= high.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          findings: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties: {
                category: {
                  type: "string",
                  enum: [
                    "uncited_claim",
                    "deterministic_disagreement",
                    "sla_risk",
                    "low_extraction_confidence",
                    "invented_requirement_code",
                    "other",
                  ],
                },
                severity: { type: "string", enum: ["low", "medium", "high"] },
                summary: { type: "string" },
                evidence: {
                  type: "string",
                  description: "Pointer: run_id, message_id, document_id, or requirement_code.",
                },
              },
              required: ["category", "severity", "summary"],
            },
          },
        },
        required: ["case_id", "findings"],
      },
    },
    {
      name: "pass_audit",
      description:
        "Terminal: no findings. Reasoning must enumerate what was checked (citation coverage, deterministic agreement, extraction floor, SLA).",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reasoning: { type: "string" },
        },
        required: ["case_id", "reasoning"],
      },
    },
  ],
  terminal_tools: ["flag_issue", "pass_audit"],
  budget: { max_turns: 4, max_input_tokens: 40_000 },
});
