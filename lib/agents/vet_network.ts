// Vet Network — matches an owner to an approved vet and books the
// microchip / vaccine / titer / endorsement procedures that compliance
// surfaced as missing. Post-approval; runs only after the three-voice
// spine clears the case.

import { type AgentDefinition, validateAgent } from "./types";

const PROCEDURE_KIND = {
  type: "string" as const,
  enum: ["microchip", "rabies_vaccine", "booster", "titer_test", "endorsement_exam", "pre_export_check"],
};

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches the owner to an approved vet near their residence and books the microchip / vaccine / titer / endorsement procedures the compliance assessment flagged.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "read_case_facts",
      description: "Read owner + pet + corridor + target_date for the case. Call first.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_pending_procedures",
      description: "Read the latest compliance assessment's requirements_missing filtered to vet-executable procedures.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "find_vets",
      description: "Search the approved vet partner network by city + species + required capabilities.",
      input_schema: {
        type: "object",
        properties: {
          city: { type: "string" },
          species: { type: "string" },
          capabilities: {
            type: "array",
            items: PROCEDURE_KIND,
            description: "Procedures the vet must be approved to perform.",
          },
        },
        required: ["city", "species", "capabilities"],
      },
    },
    {
      name: "book_appointment",
      description:
        "Reserve an appointment slot with a listed vet. The slot is held, not confirmed — confirm via emit_schedule once the full plan is viable.",
      input_schema: {
        type: "object",
        properties: {
          vet_id: { type: "string" },
          procedure: PROCEDURE_KIND,
          earliest: { type: "string", description: "ISO date — inclusive lower bound." },
          latest: { type: "string", description: "ISO date — inclusive upper bound." },
        },
        required: ["vet_id", "procedure", "earliest", "latest"],
      },
    },
    {
      name: "emit_schedule",
      description:
        "Terminal: commit the booked slots as the case's vet plan. Every appointment must cite the requirement_code it satisfies.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          appointments: {
            type: "array",
            items: {
              type: "object",
              properties: {
                vet_id: { type: "string" },
                procedure: PROCEDURE_KIND,
                scheduled_for: { type: "string", description: "ISO date-time." },
                requirement_code: { type: "string" },
              },
              required: ["vet_id", "procedure", "scheduled_for", "requirement_code"],
            },
            minItems: 1,
          },
        },
        required: ["case_id", "appointments"],
      },
    },
    {
      name: "request_owner_confirmation",
      description:
        "Terminal: proposed slots need the owner's sign-off before holding. Routes through Comms with the candidate schedule.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          summary: { type: "string" },
        },
        required: ["case_id", "summary"],
      },
    },
    {
      name: "acknowledge_no_procedures",
      description:
        "Terminal: there is nothing to book — a fresh read of the pending procedures shows every vet-executable requirement is already satisfied (e.g. a late-arriving document covered the last gap). No schedule to emit; yield control back to the orchestrator.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
        },
        required: ["case_id", "reason"],
      },
    },
    {
      name: "fail_scheduling",
      description:
        "Terminal: no feasible plan — no approved vet in city, or windows don't align with target_date. Escalates to the orchestrator with a reason.",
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
  terminal_tools: [
    "emit_schedule",
    "request_owner_confirmation",
    "acknowledge_no_procedures",
    "fail_scheduling",
  ],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
