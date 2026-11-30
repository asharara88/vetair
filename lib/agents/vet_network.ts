// Vet Network — matches the owner to an approved veterinary provider and
// books the specific service a case needs next (microchip implant, rabies
// primary/boost, titer draw, or official-vet endorsement signing).

import { type AgentDefinition, validateAgent } from "./types";

const VET_SERVICES = [
  "microchip_implant",
  "rabies_vaccine",
  "titer_test",
  "endorsement_sign",
  "health_certificate",
] as const;

export const VET_NETWORK: AgentDefinition = validateAgent({
  name: "vet_network",
  type: "vet_network",
  model: "claude-haiku-4-5",
  user_facing_label: "Vet Network",
  description:
    "Matches the owner to an approved vet and books the next required service (microchip, rabies, titer, endorsement). Never chooses a vet outside the approved list.",
  prompt_path: "lib/prompts/vet_network.md",
  tools: [
    {
      name: "read_case",
      description: "Read the case row to learn the origin country and current state.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_pet_facts",
      description: "Read the pet row — species, breed, weight. Needed to filter vets by species scope.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_assessment",
      description: "Read the most recent compliance assessment to see which requirements are still pending.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "list_approved_vets",
      description:
        "Read the approved_vets table filtered by origin country, species scope, and the requested service.",
      input_schema: {
        type: "object",
        properties: {
          country_code: { type: "string", description: "ISO-3166 alpha-2 uppercase." },
          species: { type: "string" },
          service: { type: "string", enum: [...VET_SERVICES] },
        },
        required: ["country_code", "service"],
      },
    },
    {
      name: "check_availability",
      description: "Query a vet's calendar for open slots inside the requested window.",
      input_schema: {
        type: "object",
        properties: {
          vet_id: { type: "string" },
          service: { type: "string", enum: [...VET_SERVICES] },
          from_date: { type: "string", description: "ISO YYYY-MM-DD." },
          to_date: { type: "string", description: "ISO YYYY-MM-DD." },
        },
        required: ["vet_id", "service", "from_date", "to_date"],
      },
    },
    {
      name: "propose_options",
      description:
        "Terminal: hand off to Comms with a shortlist of up to three vet options for the owner to choose from.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          service: { type: "string", enum: [...VET_SERVICES] },
          options: {
            type: "array",
            minItems: 1,
            maxItems: 3,
            items: {
              type: "object",
              properties: {
                vet_id: { type: "string" },
                vet_name: { type: "string" },
                proposed_date: { type: "string", description: "ISO YYYY-MM-DD." },
                proposed_time: { type: "string", description: "HH:MM 24-hour, local to the vet." },
                distance_km: { type: "number" },
              },
              required: ["vet_id", "vet_name", "proposed_date"],
            },
          },
        },
        required: ["case_id", "service", "options"],
      },
    },
    {
      name: "book_appointment",
      description:
        "Terminal: confirm a single booking when the owner has already selected a vet and slot. Writes an appointments row and emits a Comms confirmation task.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          vet_id: { type: "string" },
          service: { type: "string", enum: [...VET_SERVICES] },
          appointment_at: { type: "string", description: "ISO-8601 local to the vet." },
          cited_rules: {
            type: "array",
            items: { type: "string" },
            description: "Requirement codes this appointment satisfies.",
          },
        },
        required: ["case_id", "vet_id", "service", "appointment_at"],
      },
    },
    {
      name: "fail_booking",
      description:
        "Terminal: abort. Use when no approved vet offers the service in the owner's window, or when the owner's corridor isn't covered.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          service: { type: "string", enum: [...VET_SERVICES] },
          reason: { type: "string" },
        },
        required: ["case_id", "service", "reason"],
      },
    },
  ],
  terminal_tools: ["propose_options", "book_appointment", "fail_booking"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
