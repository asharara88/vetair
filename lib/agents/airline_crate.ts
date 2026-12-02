// Airline & Crate — picks the route and sizes the crate. Enforces IATA LAR
// container requirements (CR-82), temperature embargoes, and carrier-specific
// species/breed restrictions. Does not book; proposes an itinerary that the
// orchestrator's consensus round can accept or send back.

import { type AgentDefinition, validateAgent } from "./types";

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Routes the pet and sizes the IATA-compliant crate. Picks carriers that accept the species/breed, avoids temperature embargoes, and proposes an itinerary.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_pet_measurements",
      description:
        "Read pet weight_kg, height_cm, length_cm, breed. The 10% headroom rule (CR-82) applies to the longest dimension.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_country_rules",
      description:
        "Read the country_rules table filtered by corridor + species. Used to check carrier_rule and breed_restriction entries.",
      input_schema: {
        type: "object",
        properties: {
          origin: { type: "string" },
          destination: { type: "string" },
          species: { type: "string" },
        },
        required: ["origin", "destination", "species"],
      },
    },
    {
      name: "find_routes",
      description:
        "Search airline_routes by origin/destination, target date window, and species/breed acceptance.",
      input_schema: {
        type: "object",
        properties: {
          origin_airport: { type: "string" },
          destination_airport: { type: "string" },
          earliest_departure: { type: "string", description: "ISO YYYY-MM-DD" },
          latest_departure: { type: "string", description: "ISO YYYY-MM-DD" },
          species: { type: "string" },
          breed: { type: "string" },
        },
        required: ["origin_airport", "destination_airport", "earliest_departure"],
      },
    },
    {
      name: "size_crate",
      description:
        "Compute the CR-82 crate size (IATA LAR) from pet dimensions. Returns { iata_code, length_cm, width_cm, height_cm }.",
      input_schema: {
        type: "object",
        properties: {
          length_cm: { type: "number" },
          width_cm: { type: "number" },
          height_cm: { type: "number" },
          leg_height_cm: { type: "number", description: "Front-leg-to-floor height when standing." },
        },
        required: ["length_cm", "width_cm", "height_cm", "leg_height_cm"],
      },
    },
    {
      name: "propose_itinerary",
      description:
        "Terminal: emit a complete routing + crate spec for the consensus-timeline round.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          carrier: { type: "string" },
          flight_number: { type: "string" },
          departure_airport: { type: "string" },
          arrival_airport: { type: "string" },
          departure_date: { type: "string", description: "ISO YYYY-MM-DD" },
          crate_iata_code: { type: "string", description: "e.g. CR-82-500" },
          embargo_cleared: {
            type: "boolean",
            description:
              "True iff temperature forecast for both origin and destination is within the carrier's accept window on departure_date.",
          },
          cited_rules: {
            type: "array",
            items: { type: "string" },
            description:
              "requirement_codes that back any factual claim (carrier_rule, breed_restriction).",
          },
        },
        required: [
          "case_id",
          "carrier",
          "departure_airport",
          "arrival_airport",
          "departure_date",
          "crate_iata_code",
          "embargo_cleared",
          "cited_rules",
        ],
      },
    },
    {
      name: "fail_itinerary",
      description:
        "Terminal: no feasible route in the target window. Include the specific blocker (e.g. summer embargo, breed ban).",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          earliest_feasible_date: { type: "string" },
          cited_rules: { type: "array", items: { type: "string" } },
        },
        required: ["case_id", "reason", "cited_rules"],
      },
    },
    {
      name: "ask_user_for_input",
      description:
        "Terminal: ask the owner for a fact we need (e.g. preferred layover, max total travel hours).",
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
  terminal_tools: ["propose_itinerary", "fail_itinerary", "ask_user_for_input"],
  budget: { max_turns: 8, max_input_tokens: 50_000 },
});
