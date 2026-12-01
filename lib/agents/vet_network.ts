// Vet Network — matches the owner to an approved vet in their city and books
// the procedures the compliance assessment says the case still needs
// (microchip, vaccine, titer, endorsement appointment). Proposes dates; the
// Orchestrator runs the consensus timeline loop over those proposals.

import { type AgentDefinition, validateAgent } from "./types";

const PROCEDURE_KINDS = [
  "microchip_implant",
  "rabies_vaccine",
  "rabies_titer_blood_draw",
  "health_check_predeparture",
  "endorsement_appointment",
] as const;

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches the owner to an approved vet in their city and books the procedures the compliance assessment still requires. Proposes dates for the timeline consensus.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "read_case",
      description: "Read the case row (corridor, target_date, assessment_state, owner city).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_pending_procedures",
      description:
        "Read requirement_evaluations with status = pending or blocked for this case, filtered to procedure types (vaccine, titer, microchip, endorsement). This is what still needs booking.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "search_approved_vets",
      description:
        "Query the approved_vets table by the owner's city and (optionally) the procedure kind. Returns clinics with earliest available slots.",
      input_schema: {
        type: "object",
        properties: {
          city: { type: "string" },
          procedure: { type: "string", enum: [...PROCEDURE_KINDS] },
        },
        required: ["city"],
      },
    },
    {
      name: "propose_booking",
      description:
        "Non-terminal: stage a proposed date for a procedure. Called once per procedure. Dates must satisfy the requirement's `time_constraints` from the rule graph (e.g. a titer is only valid after the 30-day wait).",
      input_schema: {
        type: "object",
        properties: {
          procedure: { type: "string", enum: [...PROCEDURE_KINDS] },
          vet_id: { type: "string" },
          proposed_date: { type: "string", description: "ISO YYYY-MM-DD" },
          cites: {
            type: "array",
            items: { type: "string" },
            description: "requirement_codes the proposed date satisfies.",
          },
        },
        required: ["procedure", "vet_id", "proposed_date", "cites"],
      },
    },
    {
      name: "emit_schedule",
      description:
        "Terminal: emit the full proposed schedule for this case. The Orchestrator runs the consensus timeline loop against it alongside the Airline/Crate and Endorsement proposals.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          bookings: {
            type: "array",
            items: {
              type: "object",
              properties: {
                procedure: { type: "string", enum: [...PROCEDURE_KINDS] },
                vet_id: { type: "string" },
                proposed_date: { type: "string" },
                cites: { type: "array", items: { type: "string" } },
              },
              required: ["procedure", "vet_id", "proposed_date", "cites"],
            },
          },
          notes: { type: "string" },
        },
        required: ["case_id", "bookings"],
      },
    },
    {
      name: "fail_schedule",
      description:
        "Terminal: abort. Use when no approved vet in the owner's city covers a required procedure, or when the target_date is infeasible given the time_constraints.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          blocking_procedures: { type: "array", items: { type: "string" } },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["emit_schedule", "fail_schedule"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});

export const VET_NETWORK_PROCEDURE_KINDS = PROCEDURE_KINDS;
