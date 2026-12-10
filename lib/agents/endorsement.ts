// Endorsement — 7–10 day pre-flight window timing, MOCCAE/APHA submission,
// courier tracking. Depends on the committed flight plan from airline_crate
// so the departure anchor is stable.

import { type AgentDefinition, validateAgent } from "./types";

const ENDORSING_AUTHORITY = {
  type: "string" as const,
  enum: ["MOCCAE", "APHA", "USDA_APHIS", "AQIS", "CFIA", "DEFRA"],
};

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement Desk",
  description:
    "Computes the 7–10 day pre-flight endorsement window, submits the health certificate to the destination authority (MOCCAE, APHA, APHIS, etc.), and tracks the courier until the stamped certificate is in the owner's hand.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_flight_plan",
      description: "Read the committed flight plan — origin, destination, departure_at — plus the vet-signed health certificate reference.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "compute_window",
      description:
        "Compute the endorsement submission window for the departure date, given the destination authority's required lead time. Returns `{ earliest_submit, latest_submit, latest_endorse_by }`.",
      input_schema: {
        type: "object",
        properties: {
          departure_at: { type: "string", description: "ISO date-time." },
          authority: ENDORSING_AUTHORITY,
        },
        required: ["departure_at", "authority"],
      },
    },
    {
      name: "submit_health_certificate",
      description:
        "Submit the vet-signed health certificate to the endorsing authority. Returns the submission handle + the authority's internal reference.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          document_id: { type: "string", description: "The health certificate document.id." },
          authority: ENDORSING_AUTHORITY,
          scheduled_pickup: { type: "string", description: "ISO date-time when the courier collects the stamped original." },
        },
        required: ["case_id", "document_id", "authority", "scheduled_pickup"],
      },
    },
    {
      name: "track_courier",
      description: "Poll the courier for the stamped original's status. Non-terminal — call repeatedly while `in_transit`.",
      input_schema: {
        type: "object",
        properties: { tracking_number: { type: "string" } },
        required: ["tracking_number"],
      },
    },
    {
      name: "emit_endorsement_plan",
      description:
        "Terminal: commit the submission window + courier reference as the case's endorsement plan. Cites both the destination requirement_code and the authority's reference.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: ENDORSING_AUTHORITY,
          submit_by: { type: "string", description: "ISO date — latest safe submission date." },
          endorse_by: { type: "string", description: "ISO date — latest safe endorsement date." },
          courier_tracking: { type: "string" },
          cited_rules: {
            type: "array",
            items: { type: "string" },
            minItems: 1,
          },
        },
        required: ["case_id", "authority", "submit_by", "endorse_by", "cited_rules"],
      },
    },
    {
      name: "mark_endorsed",
      description: "Terminal: the stamped original is in-hand and verified. Advances the case toward booking/transit.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          endorsed_at: { type: "string" },
          reference: { type: "string" },
        },
        required: ["case_id", "endorsed_at", "reference"],
      },
    },
    {
      name: "fail_endorsement",
      description:
        "Terminal: the window closed without a valid stamped certificate, or the authority rejected the submission. Escalates with the specific failure mode.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["emit_endorsement_plan", "mark_endorsed", "fail_endorsement"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
