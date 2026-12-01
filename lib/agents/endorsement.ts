// Endorsement — the 10-day window specialist. Schedules the APHA / MOCCAE /
// equivalent government endorsement appointment so the stamped certificate
// lands inside the destination country's accepted validity window (typically
// 7–10 days pre-flight). Tracks courier status once the papers are in motion.

import { type AgentDefinition, validateAgent } from "./types";

const AUTHORITIES = ["APHA", "MOCCAE", "USDA_APHIS", "CFIA", "DEFRA"] as const;

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement Desk",
  description:
    "Schedules the government endorsement appointment so the certificate falls inside the 7–10 day pre-flight window, and tracks courier status once the paperwork is in motion.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_case",
      description: "Read the case row (corridor, proposed_flight_date, assessment_state).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_endorsement_rule",
      description:
        "Read the country_rule with requirement_type = endorsement for this corridor. Returns the accepted window (days_before_flight_min / max), issuing authority, and source_url.",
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
      name: "list_authority_slots",
      description:
        "Query the issuing authority's bookable slots (via the configured integration or manual-ops table) around the proposed flight date.",
      input_schema: {
        type: "object",
        properties: {
          authority: { type: "string", enum: [...AUTHORITIES] },
          earliest_date: { type: "string" },
          latest_date: { type: "string" },
        },
        required: ["authority", "earliest_date", "latest_date"],
      },
    },
    {
      name: "track_courier",
      description:
        "Non-terminal: fetch the current courier status for an endorsement that is in motion. Used on re-dispatch after the appointment has happened.",
      input_schema: {
        type: "object",
        properties: {
          tracking_number: { type: "string" },
          courier: { type: "string" },
        },
        required: ["tracking_number"],
      },
    },
    {
      name: "emit_endorsement_plan",
      description:
        "Terminal: emit the proposed appointment date. The Orchestrator slots it into the consensus timeline.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: { type: "string", enum: [...AUTHORITIES] },
          proposed_date: { type: "string", description: "ISO YYYY-MM-DD" },
          days_before_flight: { type: "integer", minimum: 0, maximum: 30 },
          cites: {
            type: "array",
            items: { type: "string" },
            description: "requirement_codes the window satisfies.",
          },
          notes: { type: "string" },
        },
        required: ["case_id", "authority", "proposed_date", "days_before_flight", "cites"],
      },
    },
    {
      name: "fail_endorsement",
      description:
        "Terminal: abort. Use when no authority slot exists inside the valid pre-flight window, or when prerequisites (health_check, titer result) are not yet satisfied.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          blocking_rules: { type: "array", items: { type: "string" } },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["emit_endorsement_plan", "fail_endorsement"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});

export const ENDORSEMENT_AUTHORITIES = AUTHORITIES;
