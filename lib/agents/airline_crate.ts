// Airline & Crate — IATA LAR compliance, CR-82 sizing, route selection,
// temperature embargo. Picks the cheapest viable flight that clears
// breed and temperature rules, then nominates a crate size for the pet.

import { type AgentDefinition, validateAgent } from "./types";

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Selects a flight and crate size that satisfy IATA LAR, airline breed rules, and temperature embargoes for the corridor and target date.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_pet_dimensions",
      description:
        "Read the pet row (species, breed, weight_kg, latest measurements). Dimensions drive CR-82 crate sizing and cargo-hold eligibility.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "list_candidate_flights",
      description:
        "List flights for the corridor around the target date that currently accept live-animal cargo for the pet's species.",
      input_schema: {
        type: "object",
        properties: {
          origin: { type: "string" },
          destination: { type: "string" },
          target_date: { type: "string" },
          window_days: { type: "integer", minimum: 1, maximum: 30 },
        },
        required: ["origin", "destination", "target_date"],
      },
    },
    {
      name: "read_airline_breed_restrictions",
      description:
        "Read breed and temperature restrictions published by a specific airline. Brachycephalic and winter embargoes live here.",
      input_schema: {
        type: "object",
        properties: { airline_code: { type: "string" } },
        required: ["airline_code"],
      },
    },
    {
      name: "propose_booking",
      description:
        "Terminal: propose a flight + crate size. The orchestrator confirms with the owner before purchase.",
      input_schema: {
        type: "object",
        properties: {
          airline_code: { type: "string" },
          flight_number: { type: "string" },
          departure_date: { type: "string" },
          crate_size_code: {
            type: "string",
            description: "IATA CR-82 size code (e.g. PP50, PP70).",
          },
          estimated_cost_usd: { type: "number" },
          notes: { type: "string" },
        },
        required: ["airline_code", "flight_number", "departure_date", "crate_size_code"],
      },
    },
    {
      name: "no_route_available",
      description:
        "Terminal: no flight in the window clears the breed / temperature / cargo rules. Escalates to the exception handler.",
      input_schema: {
        type: "object",
        properties: {
          reason: { type: "string" },
          suggested_next_window: { type: "string" },
        },
        required: ["reason"],
      },
    },
  ],
  terminal_tools: ["propose_booking", "no_route_available"],
  budget: { max_turns: 6, max_input_tokens: 50_000 },
});
