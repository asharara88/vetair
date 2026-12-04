// Vet Network — matches an owner to an approved vet and books the pre-flight
// procedures (microchip implant, rabies vaccine, titer draw, endorsement exam).
// Downstream agents (endorsement, airline_crate) read its bookings.

import { type AgentDefinition, validateAgent } from "./types";

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches the owner to an approved vet and books microchip, vaccine, titer, and endorsement appointments inside the legal window.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "list_vets",
      description:
        "Read the approved_vets table filtered by origin_country and (optionally) city. Only USDA/AQSIQ/MOCCAE-endorsed vets are returned.",
      input_schema: {
        type: "object",
        properties: {
          country: { type: "string" },
          city: { type: "string" },
          endorsing_authority: {
            type: "string",
            enum: ["USDA", "APHA", "MOCCAE", "AQSIQ", "DEFRA"],
          },
        },
        required: ["country"],
      },
    },
    {
      name: "read_vet_schedule",
      description: "Read a vet's open slot availability over a date range.",
      input_schema: {
        type: "object",
        properties: {
          vet_id: { type: "string" },
          from_date: { type: "string", description: "ISO YYYY-MM-DD" },
          to_date: { type: "string", description: "ISO YYYY-MM-DD" },
        },
        required: ["vet_id", "from_date", "to_date"],
      },
    },
    {
      name: "read_pet_facts",
      description: "Read the case's pet row (microchip status, vaccine history, weight).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "propose_appointment",
      description:
        "Non-terminal: write a draft appointment to the case timeline for consensus review. The orchestrator checks it against endorsement + airline_crate before confirming.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          vet_id: { type: "string" },
          procedure: {
            type: "string",
            enum: ["microchip_implant", "rabies_vaccine", "titer_draw", "endorsement_exam", "health_certificate"],
          },
          appointment_at: { type: "string", description: "ISO 8601 timestamp" },
          duration_minutes: { type: "integer", minimum: 15, maximum: 240 },
        },
        required: ["case_id", "vet_id", "procedure", "appointment_at"],
      },
    },
    {
      name: "book_appointment",
      description:
        "Terminal: confirm a proposed appointment with the vet. Writes to vet_appointments and marks the case timeline step done.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          vet_id: { type: "string" },
          procedure: {
            type: "string",
            enum: ["microchip_implant", "rabies_vaccine", "titer_draw", "endorsement_exam", "health_certificate"],
          },
          appointment_at: { type: "string" },
        },
        required: ["case_id", "vet_id", "procedure", "appointment_at"],
      },
    },
    {
      name: "no_eligible_vet",
      description:
        "Terminal: no approved vet matches the corridor + window. The orchestrator will either widen the search radius or escalate.",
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
  terminal_tools: ["book_appointment", "no_eligible_vet"],
  budget: { max_turns: 6, max_input_tokens: 30_000 },
});
