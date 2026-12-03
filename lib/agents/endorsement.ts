// Endorsement — manages the pre-flight government endorsement window
// (MOCCAE in UAE outbound, APHA in UK outbound, USDA/APHIS in US outbound).
// Endorsements are valid 7–10 days before travel in most corridors; this
// agent sequences the vet appointment → endorsement submission → courier
// handoff and emits status events that Comms translates for the owner.

import { type AgentDefinition, validateAgent } from "./types";

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement Team",
  description:
    "Manages the pre-flight government endorsement: computes the submission window, sequences vet handoff and courier dispatch, and tracks acknowledgement from the issuing authority (MOCCAE / APHA / USDA-APHIS).",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_case_timeline",
      description:
        "Read the proposed flight date, vet-appointment slot, and corridor so the endorsement window can be computed.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_endorsement_rules",
      description:
        "Read the issuing authority + submission window + required supporting docs for this origin country.",
      input_schema: {
        type: "object",
        properties: {
          origin_country: { type: "string" },
          destination_country: { type: "string" },
          species: { type: "string", enum: ["dog", "cat", "ferret"] },
        },
        required: ["origin_country", "destination_country", "species"],
      },
    },
    {
      name: "compute_window",
      description:
        "Return the endorsement submission window (earliest + latest ISO date) given the flight date and corridor rules.",
      input_schema: {
        type: "object",
        properties: {
          flight_date: { type: "string" },
          window_days_min: { type: "integer", minimum: 1, maximum: 30 },
          window_days_max: { type: "integer", minimum: 1, maximum: 30 },
        },
        required: ["flight_date", "window_days_min", "window_days_max"],
      },
    },
    {
      name: "submit_endorsement",
      description:
        "Terminal: file the endorsement with the issuing authority. In V1 this is a courier dispatch task for a human operator; the record is written so Comms can update the owner.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: { type: "string", enum: ["MOCCAE", "APHA", "USDA_APHIS", "AQIS", "CFIA", "other"] },
          submission_date: { type: "string" },
          supporting_documents: {
            type: "array",
            items: { type: "string", description: "document_id" },
            minItems: 1,
          },
          courier: { type: "string", description: "e.g. DHL, Aramex, hand-delivery." },
          tracking_number: { type: "string" },
        },
        required: ["case_id", "authority", "submission_date", "supporting_documents"],
      },
    },
    {
      name: "record_acknowledgement",
      description:
        "Terminal: record the authority's acknowledgement (stamped health certificate scan uploaded or API confirmation received).",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          document_id: { type: "string", description: "uploaded stamped certificate" },
          acknowledged_at: { type: "string" },
        },
        required: ["case_id", "document_id", "acknowledged_at"],
      },
    },
    {
      name: "window_infeasible",
      description:
        "Terminal: the vet appointment and flight date cannot fit the endorsement window. Routes to Orchestrator for timeline re-plan.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          earliest_feasible_flight: { type: "string" },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["submit_endorsement", "record_acknowledgement", "window_infeasible"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
