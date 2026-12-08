// Vet Network — books the owner-side procedures.
// Matches an approved vet in the owner's city, slots microchip / rabies /
// titer / endorsement appointments inside the legal window the deterministic
// engine computes. Dispatched only after Compliance has emitted an assessment.

import { type AgentDefinition, validateAgent } from "./types";

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Books the owner-side procedures. Matches an approved vet, slots microchip/vaccine/titer/endorsement appointments in the legal window.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "read_case_bundle",
      description:
        "Read the case + pet + owner + latest assessment in one hit. Includes earliest_legal_departure and requirements_missing.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "list_vets",
      description:
        "Read approved vets filtered by city + species + capability (microchip, rabies, titer, endorsement).",
      input_schema: {
        type: "object",
        properties: {
          city: { type: "string" },
          species: { type: "string" },
          capability: {
            type: "string",
            enum: ["microchip", "rabies", "titer", "endorsement", "dhpp", "fvrcp"],
          },
        },
        required: ["city", "capability"],
      },
    },
    {
      name: "propose_appointments",
      description:
        "Terminal: emit a slate of proposed appointments. Each entry must cite the requirement_code it satisfies and fall within that rule's legal window.",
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
                vet_name: { type: "string" },
                procedure: {
                  type: "string",
                  enum: [
                    "microchip",
                    "rabies",
                    "titer_draw",
                    "endorsement",
                    "dhpp",
                    "fvrcp",
                    "health_cert",
                  ],
                },
                proposed_date: { type: "string", description: "ISO YYYY-MM-DD" },
                requirement_code: { type: "string" },
                notes: { type: "string" },
              },
              required: ["vet_id", "procedure", "proposed_date", "requirement_code"],
            },
            minItems: 1,
          },
        },
        required: ["case_id", "appointments"],
      },
    },
    {
      name: "request_owner_city",
      description:
        "Terminal: the owner's city is missing or ambiguous. Ask Comms to request it before any booking can happen.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "fail_no_coverage",
      description:
        "Terminal: no vet in the owner's city has the required capability. Escalate to human.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          missing_capability: { type: "string" },
          city: { type: "string" },
        },
        required: ["case_id", "missing_capability", "city"],
      },
    },
  ],
  terminal_tools: ["propose_appointments", "request_owner_city", "fail_no_coverage"],
  budget: { max_turns: 5, max_input_tokens: 30_000 },
});
