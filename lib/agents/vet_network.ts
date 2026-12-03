// Vet Network — matches owner to an approved vet and books the procedures
// that drive compliance (microchip, rabies, titer, pre-flight endorsement).
// Does not perform compliance reasoning; it proposes dates that the
// Orchestrator feeds into the consensus timeline round (see AGENT.md §2.2).

import { type AgentDefinition, validateAgent } from "./types";

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches the owner to an approved vet and books the procedures that drive compliance (microchip, rabies, titer, endorsement). Proposes dates for the consensus timeline round.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "read_case_facts",
      description:
        "Read owner residence + pet species/breed/weight + required procedures for this corridor.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "list_approved_vets",
      description:
        "Return approved vet clinics within range of the owner's residence that can perform the listed procedures.",
      input_schema: {
        type: "object",
        properties: {
          residence_country: { type: "string" },
          residence_city: { type: "string" },
          procedures: {
            type: "array",
            items: {
              type: "string",
              enum: ["microchip", "rabies", "titer", "health_check", "endorsement"],
            },
          },
        },
        required: ["residence_country", "procedures"],
      },
    },
    {
      name: "read_vet_availability",
      description:
        "Return the clinic's next N open appointment slots for a given procedure.",
      input_schema: {
        type: "object",
        properties: {
          clinic_id: { type: "string" },
          procedure: {
            type: "string",
            enum: ["microchip", "rabies", "titer", "health_check", "endorsement"],
          },
          earliest_date: { type: "string", description: "ISO date; slots before this are filtered." },
          limit: { type: "integer", minimum: 1, maximum: 20 },
        },
        required: ["clinic_id", "procedure"],
      },
    },
    {
      name: "propose_booking",
      description:
        "Terminal: propose a concrete booking for the Orchestrator's consensus round. The slot is held but not confirmed until Orchestrator approves.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          clinic_id: { type: "string" },
          procedure: {
            type: "string",
            enum: ["microchip", "rabies", "titer", "health_check", "endorsement"],
          },
          slot_start: { type: "string", description: "ISO datetime of the proposed slot." },
          rationale: { type: "string" },
        },
        required: ["case_id", "clinic_id", "procedure", "slot_start", "rationale"],
      },
    },
    {
      name: "confirm_booking",
      description:
        "Terminal: commit a proposal that Orchestrator has approved. Writes to vet_bookings.",
      input_schema: {
        type: "object",
        properties: {
          proposal_id: { type: "string" },
        },
        required: ["proposal_id"],
      },
    },
    {
      name: "no_clinic_available",
      description:
        "Terminal: no approved clinic within range can meet the required window. Routes to Orchestrator for timeline re-plan.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          procedure: { type: "string" },
          reason: { type: "string" },
        },
        required: ["case_id", "procedure", "reason"],
      },
    },
  ],
  terminal_tools: ["propose_booking", "confirm_booking", "no_clinic_available"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
