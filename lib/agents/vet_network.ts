// Vet Network — matches an owner to an approved vet in the origin country and
// books the procedural appointments on the critical path (microchip implant,
// rabies vaccine, titer draw, pre-export endorsement). Does not reason about
// regulations — it reads the assessment's requirements_missing and schedules.

import { type AgentDefinition, validateAgent } from "./types";

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches the owner to an approved vet and books the microchip, vaccine, titer, and endorsement appointments on the compliance critical path.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "read_assessment",
      description:
        "Read the latest compliance assessment to see which requirement_codes still need a vet procedure.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "find_vets",
      description:
        "Search the approved-vet directory by origin city and the procedure kind the case needs.",
      input_schema: {
        type: "object",
        properties: {
          city: { type: "string" },
          country_code: { type: "string" },
          procedure: {
            type: "string",
            enum: ["microchip", "rabies_vaccine", "titer_draw", "health_check", "endorsement"],
          },
        },
        required: ["country_code", "procedure"],
      },
    },
    {
      name: "propose_appointment",
      description:
        "Hold a tentative slot at a specific vet. Does not confirm — Comms notifies the owner and we wait for their reply.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          vet_id: { type: "string" },
          procedure: {
            type: "string",
            enum: ["microchip", "rabies_vaccine", "titer_draw", "health_check", "endorsement"],
          },
          date: { type: "string", description: "ISO YYYY-MM-DD" },
          requirement_code: {
            type: "string",
            description: "The requirement_code this appointment satisfies.",
          },
        },
        required: ["case_id", "vet_id", "procedure", "date", "requirement_code"],
      },
    },
    {
      name: "book_appointment",
      description:
        "Terminal: commit the held slot once the owner has approved it. Writes to vet_appointments.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          vet_id: { type: "string" },
          procedure: {
            type: "string",
            enum: ["microchip", "rabies_vaccine", "titer_draw", "health_check", "endorsement"],
          },
          date: { type: "string" },
          requirement_code: { type: "string" },
        },
        required: ["case_id", "vet_id", "procedure", "date", "requirement_code"],
      },
    },
    {
      name: "propose_date",
      description:
        "Terminal: feed a candidate date back to the orchestrator's consensus-timeline round when the exact slot depends on other agents.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          procedure: {
            type: "string",
            enum: ["microchip", "rabies_vaccine", "titer_draw", "health_check", "endorsement"],
          },
          date: { type: "string" },
          rationale: { type: "string" },
        },
        required: ["case_id", "procedure", "date", "rationale"],
      },
    },
    {
      name: "ask_user_for_input",
      description:
        "Terminal: route a question to the owner via Comms (e.g. preferred time of day, home city confirmation).",
      input_schema: {
        type: "object",
        properties: {
          field: { type: "string" },
          question: { type: "string" },
        },
        required: ["field", "question"],
      },
    },
  ],
  terminal_tools: ["book_appointment", "propose_date", "ask_user_for_input"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
