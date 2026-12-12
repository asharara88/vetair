// Vet Network — matches an owner to an approved clinic in the origin city and
// books the pre-flight procedures compliance flagged as needed (microchip,
// vaccine, titer draw, endorsement exam). Never reasons about country rules;
// it consumes a compliance plan and schedules against it.

import { type AgentDefinition, validateAgent } from "./types";

const PROCEDURE_ENUM = [
  "microchip",
  "rabies_vaccine",
  "titer_draw",
  "endorsement_exam",
  "health_certificate",
  "parasite_treatment",
] as const;

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches the owner to an approved clinic in the origin city and books the procedures compliance flagged as needed. Never invents clinics; reads the approved network.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "read_case_dates",
      description:
        "Read the case's target_date, earliest_legal_departure, and any dependent requirement deadlines.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_assessment_plan",
      description:
        "Read the most recent compliance assessment's `requirements_missing` so you know which procedures still need booking.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "search_vet_network",
      description:
        "Query the approved_vets table for clinics in the origin city that offer the requested procedure kinds.",
      input_schema: {
        type: "object",
        properties: {
          city: { type: "string" },
          country: { type: "string" },
          species: { type: "string" },
          procedures: {
            type: "array",
            items: { type: "string", enum: [...PROCEDURE_ENUM] },
            minItems: 1,
          },
        },
        required: ["city", "country", "procedures"],
      },
    },
    {
      name: "propose_appointment",
      description:
        "Propose a single appointment for a clinic+procedure+date. Dates are ISO `YYYY-MM-DD`. No side effects; the terminal emit_booking_plan commits.",
      input_schema: {
        type: "object",
        properties: {
          clinic_id: { type: "string" },
          procedure: { type: "string", enum: [...PROCEDURE_ENUM] },
          proposed_date: { type: "string" },
          justification: {
            type: "string",
            description:
              "Why this date meets the compliance window (e.g. `21-day wait after rabies`).",
          },
        },
        required: ["clinic_id", "procedure", "proposed_date", "justification"],
      },
    },
    {
      name: "emit_booking_plan",
      description:
        "Terminal: write the full booking plan. Every appointment must cite the requirement_code it satisfies and must fall inside its legal window.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          clinic_id: { type: "string" },
          appointments: {
            type: "array",
            items: {
              type: "object",
              properties: {
                procedure: { type: "string", enum: [...PROCEDURE_ENUM] },
                date: { type: "string" },
                requirement_code: { type: "string" },
              },
              required: ["procedure", "date", "requirement_code"],
            },
            minItems: 1,
          },
        },
        required: ["case_id", "clinic_id", "appointments"],
      },
    },
    {
      name: "request_document",
      description:
        "Terminal: ask the owner via Comms to upload a prerequisite (e.g. existing microchip record) before booking can proceed.",
      input_schema: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["microchip", "rabies", "vet_records", "passport"],
          },
        },
        required: ["kind"],
      },
    },
    {
      name: "fail_matching",
      description:
        "Terminal: abort. Use when no approved clinic in the origin city offers all the required procedures, or no feasible date set exists inside the legal window.",
      input_schema: {
        type: "object",
        properties: { reason: { type: "string" } },
        required: ["reason"],
      },
    },
  ],
  terminal_tools: ["emit_booking_plan", "request_document", "fail_matching"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
