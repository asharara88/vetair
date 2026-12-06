// Vet Network — matches an owner to an approved local vet, then books the
// procedures the compliance assessment requires (microchip, rabies, titer,
// MOCCAE/APHA endorsement appointment). Fulfillment phase; runs only after
// the compliance spine has emitted an `approved` or `conditionally_approved`
// verdict.
//
// During the concierge phase, "book" means notify the operator with a
// concrete appointment proposal — the real booking is a human action. The
// terminal contract still matches a fully-automated future.

import { type AgentDefinition, validateAgent } from "./types";

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "fulfillment",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches the owner to an approved vet in the origin country and proposes concrete appointment slots for the procedures the assessment requires (microchip, vaccine, titer, endorsement).",
  prompt_path: "lib/prompts/vet-network.md",
  tools: [
    {
      name: "read_assessment",
      description:
        "Read the most recent compliance assessment to know which procedures are required and in what order.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "list_approved_vets",
      description:
        "Return approved vets filtered by country and (optionally) city, ordered by proximity to the owner.",
      input_schema: {
        type: "object",
        properties: {
          country: { type: "string" },
          city: { type: "string" },
          radius_km: { type: "integer", minimum: 1, maximum: 200 },
        },
        required: ["country"],
      },
    },
    {
      name: "read_vet_availability",
      description:
        "Return the vet's declared availability windows for a procedure type within a date range.",
      input_schema: {
        type: "object",
        properties: {
          vet_id: { type: "string" },
          procedure: {
            type: "string",
            enum: ["microchip", "rabies", "titer", "health_cert", "endorsement"],
          },
          window_start: { type: "string", description: "ISO date" },
          window_end: { type: "string", description: "ISO date" },
        },
        required: ["vet_id", "procedure", "window_start", "window_end"],
      },
    },
    {
      name: "propose_appointments",
      description:
        "Terminal: record a concrete appointment plan (one row per procedure) and notify the operator. Each slot must cite the requirement_code it satisfies.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          vet_id: { type: "string" },
          appointments: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties: {
                procedure: {
                  type: "string",
                  enum: ["microchip", "rabies", "titer", "health_cert", "endorsement"],
                },
                proposed_at: { type: "string", description: "ISO datetime" },
                satisfies_rule: { type: "string" },
              },
              required: ["procedure", "proposed_at", "satisfies_rule"],
            },
          },
        },
        required: ["case_id", "vet_id", "appointments"],
      },
    },
    {
      name: "no_vet_available",
      description:
        "Terminal: no approved vet can meet the timeline. Hands the case to exception_handler with corridor + window.",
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
  terminal_tools: ["propose_appointments", "no_vet_available"],
  budget: { max_turns: 5, max_input_tokens: 30_000 },
});
