// Vet Network — matches an owner to an approved vet and books the
// microchip / vaccine / titer / endorsement appointments that the
// compliance assessment identified as outstanding.

import { type AgentDefinition, validateAgent } from "./types";

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches the case to an approved vet in the pet's city, then books the procedures the latest compliance assessment lists as missing.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "read_assessment",
      description:
        "Read the most recent compliance assessment for the case — in particular the requirements_missing that need vet action.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "list_approved_vets",
      description:
        "List approved vets who cover the pet's city and the destination corridor.",
      input_schema: {
        type: "object",
        properties: {
          city: { type: "string" },
          destination_country: { type: "string" },
        },
        required: ["city", "destination_country"],
      },
    },
    {
      name: "propose_appointment",
      description:
        "Terminal: propose one appointment (vet + procedure + earliest feasible slot). The orchestrator confirms with the owner before the booking is committed.",
      input_schema: {
        type: "object",
        properties: {
          vet_id: { type: "string" },
          procedure: {
            type: "string",
            enum: ["microchip", "rabies_vaccine", "titer_blood_draw", "health_cert_exam", "endorsement_sign_off"],
          },
          proposed_date: { type: "string", description: "ISO YYYY-MM-DD" },
          requirement_code: {
            type: "string",
            description: "The requirement_code from the assessment that this appointment satisfies.",
          },
        },
        required: ["vet_id", "procedure", "proposed_date", "requirement_code"],
      },
    },
    {
      name: "no_vet_available",
      description:
        "Terminal: no vet in the network can serve this city + corridor. Escalates to the exception handler so the operator can source one.",
      input_schema: {
        type: "object",
        properties: {
          reason: { type: "string" },
          city: { type: "string" },
        },
        required: ["reason", "city"],
      },
    },
  ],
  terminal_tools: ["propose_appointment", "no_vet_available"],
  budget: { max_turns: 4, max_input_tokens: 30_000 },
});
