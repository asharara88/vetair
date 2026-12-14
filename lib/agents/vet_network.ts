// Vet Network — books vet appointments against the approved vet list.
// Fires after a case is approved and we need physical procedures scheduled:
// microchip implant, rabies vaccine, titer draw, pre-export health exam.
//
// The agent does not itself know what procedures are required — that comes
// from the latest compliance assessment. It picks a vet, picks a slot inside
// the earliest_legal / target_date window, and returns a booking payload.

import { type AgentDefinition, validateAgent } from "./types";

export const PROCEDURE_KINDS = [
  "microchip",
  "rabies_vaccine",
  "booster_vaccine",
  "titer_draw",
  "titer_follow_up",
  "health_exam",
  "endorsement_prep",
] as const;

export type ProcedureKind = (typeof PROCEDURE_KINDS)[number];

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches owner to an approved vet and books microchip / vaccine / titer / endorsement-prep appointments inside the compliance window.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "read_approved_vets",
      description:
        "Read the approved_vets table filtered by the owner's residence country and city, with their service tags and open slots.",
      input_schema: {
        type: "object",
        properties: {
          country: { type: "string" },
          city: { type: "string" },
          procedure: { type: "string", enum: [...PROCEDURE_KINDS] },
        },
        required: ["country", "procedure"],
      },
    },
    {
      name: "read_case_timeline",
      description:
        "Read the case's earliest_legal_departure and target_date so bookings fall inside the legal window.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_pending_procedures",
      description:
        "Read the open requirement_evaluations rows that still need a physical procedure (status in {pending,blocked}).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "book_appointment",
      description:
        "Terminal: write a booking row for a single procedure. Repeat the loop for multiple procedures by returning to orchestrator and being redispatched.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          vet_id: { type: "string" },
          procedure: { type: "string", enum: [...PROCEDURE_KINDS] },
          scheduled_at: {
            type: "string",
            description: "ISO 8601 timestamp of the slot.",
          },
          requirement_codes: {
            type: "array",
            items: { type: "string" },
            description:
              "Requirement codes this appointment is being booked to satisfy.",
          },
        },
        required: [
          "case_id",
          "vet_id",
          "procedure",
          "scheduled_at",
          "requirement_codes",
        ],
      },
    },
    {
      name: "request_owner_confirmation",
      description:
        "Terminal: propose a shortlist of slots to the owner via Comms and wait for a reply. Use when multiple vets fit and the owner should choose.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          procedure: { type: "string", enum: [...PROCEDURE_KINDS] },
          options: {
            type: "array",
            items: {
              type: "object",
              properties: {
                vet_id: { type: "string" },
                scheduled_at: { type: "string" },
                note: { type: "string" },
              },
              required: ["vet_id", "scheduled_at"],
            },
            minItems: 1,
            maxItems: 3,
          },
        },
        required: ["case_id", "procedure", "options"],
      },
    },
    {
      name: "fail_booking",
      description:
        "Terminal: no vet in the network can serve the owner inside the legal window. Escalates to operator.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          procedure: { type: "string", enum: [...PROCEDURE_KINDS] },
          reason: { type: "string" },
        },
        required: ["case_id", "procedure", "reason"],
      },
    },
  ],
  terminal_tools: [
    "book_appointment",
    "request_owner_confirmation",
    "fail_booking",
  ],
  budget: { max_turns: 5, max_input_tokens: 40_000 },
});
