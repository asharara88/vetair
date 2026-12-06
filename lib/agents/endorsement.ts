// Endorsement — handles the government endorsement leg. The health
// certificate must be endorsed by the ORIGIN country's competent authority
// (MOCCAE for UAE exports, APHA for UK exports, USDA-APHIS for US exports,
// etc.) inside a window whose length is set by the DESTINATION country's
// import rules — typically 7–10 days before departure — and then physically
// travel with the pet.
//
// This agent enforces timing, prepares the submission payload, tracks the
// courier roundtrip, and flags any slip against the flight date.

import { type AgentDefinition, validateAgent } from "./types";

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "fulfillment",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement",
  description:
    "Owns the endorsement leg. Computes the pre-flight window (length set by the destination country's import rules), prepares the submission to the origin country's competent authority (USDA-APHIS, APHA, MOCCAE, etc.), tracks the courier to and from it, and flags any slip that would miss the flight.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_booking",
      description:
        "Read the confirmed flight (airline, departure_at, origin_airport) and the pet's health certificate document id.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "compute_endorsement_window",
      description:
        "Deterministic: return earliest and latest legal submission dates for the destination country's endorsement window relative to the flight date.",
      input_schema: {
        type: "object",
        properties: {
          destination_country: { type: "string" },
          departure_at: { type: "string", description: "ISO datetime" },
        },
        required: ["destination_country", "departure_at"],
      },
    },
    {
      name: "prepare_submission",
      description:
        "Build the endorsement submission package (forms + document attachments). Idempotent: returns an existing submission id if one is already prepared for this case.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: {
            type: "string",
            enum: ["MOCCAE", "APHA", "USDA_APHIS", "AQIS", "CFIA", "other"],
          },
        },
        required: ["case_id", "authority"],
      },
    },
    {
      name: "track_courier",
      description:
        "Look up the current courier status for an outbound or return shipment on this case.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          direction: { type: "string", enum: ["outbound", "return"] },
        },
        required: ["case_id", "direction"],
      },
    },
    {
      name: "emit_endorsement_plan",
      description:
        "Terminal: write the endorsement plan — window, authority, submission id, courier legs, cutoff — and notify the operator.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: { type: "string" },
          submission_id: { type: "string" },
          window_start: { type: "string" },
          window_end: { type: "string" },
          outbound_courier_ref: { type: "string" },
          return_courier_ref: { type: "string" },
          cutoff_at: {
            type: "string",
            description: "The ISO datetime after which missing the return breaks the flight.",
          },
        },
        required: ["case_id", "authority", "window_start", "window_end", "cutoff_at"],
      },
    },
    {
      name: "flag_window_miss",
      description:
        "Terminal: the endorsement cannot be completed before the flight. Hands to exception_handler with a concrete slip description.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          days_short: { type: "integer" },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["emit_endorsement_plan", "flag_window_miss"],
  budget: { max_turns: 5, max_input_tokens: 30_000 },
});
