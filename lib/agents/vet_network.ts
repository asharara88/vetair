// Vet Network — matches an owner to an approved vet in the origin country and
// books procedures (microchip, rabies, titer, endorsement) against the compliance
// timeline the primary assessment produced.

import { type AgentDefinition, validateAgent } from "./types";

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches the owner to an approved vet in the origin country and books microchip, rabies, titer and endorsement appointments.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "read_approved_vets",
      description:
        "Read the approved_vets table filtered by origin country and (optionally) city.",
      input_schema: {
        type: "object",
        properties: {
          country: { type: "string" },
          city: { type: "string" },
          service: {
            type: "string",
            enum: ["microchip", "rabies", "dhpp", "fvrcp", "titer", "endorsement"],
          },
        },
        required: ["country"],
      },
    },
    {
      name: "read_assessment",
      description:
        "Read the most recent compliance assessment to see which procedures are required.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_case_timeline",
      description:
        "Read earliest_legal_departure and target_date. earliest_legal_departure is the OUTPUT of a satisfied wait, not a window every procedure must precede: microchip/rabies/titer usually precede it, while endorsement sits in the pre-departure window relative to target_date (which typically falls after earliest_legal_departure). Use target_date to back-compute per-rule prerequisite windows.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "propose_booking",
      description:
        "Terminal: propose a vet booking. The orchestrator confirms with the owner before the appointment is committed. Each `procedure_dates[].proposed_date` must precede `target_date` and sit inside its `cited_rule`'s prerequisite window (e.g. rabies on or before `target_date` minus the governing wait; endorsement inside the pre-departure window).",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          vet_id: { type: "string" },
          procedure_dates: {
            type: "array",
            items: {
              type: "object",
              properties: {
                service: {
                  type: "string",
                  enum: [
                    "microchip",
                    "rabies",
                    "dhpp",
                    "fvrcp",
                    "titer",
                    "endorsement",
                  ],
                },
                proposed_date: { type: "string", description: "YYYY-MM-DD" },
                cited_rule: {
                  type: "string",
                  description: "requirement_code this date satisfies",
                },
              },
              required: ["service", "proposed_date", "cited_rule"],
            },
            minItems: 1,
          },
        },
        required: ["case_id", "vet_id", "procedure_dates"],
      },
    },
    {
      name: "no_vet_available",
      description:
        "Terminal: no approved vet matches the window. Hands back to the orchestrator for a corridor- or date-level fix.",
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
  terminal_tools: ["propose_booking", "no_vet_available"],
  budget: { max_turns: 5, max_input_tokens: 30_000 },
});
