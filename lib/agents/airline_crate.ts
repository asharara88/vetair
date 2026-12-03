// Airline & Crate — route selection, IATA LAR crate sizing, temperature
// embargo check. Proposes a flight + crate into the consensus timeline
// round; does not purchase tickets (that's a human step in V1).

import { type AgentDefinition, validateAgent } from "./types";

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Selects a feasible route and crate per IATA LAR. Checks CR-82 sizing from pet dimensions and the destination's temperature embargo window. Proposes a flight date and crate spec.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_pet_dimensions",
      description:
        "Read the pet's measured dimensions (length_cm, height_cm, width_cm, weight_kg) if present. Falls back to breed-average when a dimension is null.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "size_crate",
      description:
        "Compute the minimum IATA LAR CR-82 compliant crate interior (length x width x height in cm) for the supplied dimensions. Returns the recommended commercial crate size code (e.g. PP50, PP70).",
      input_schema: {
        type: "object",
        properties: {
          length_cm: { type: "number", minimum: 1 },
          height_cm: { type: "number", minimum: 1 },
          width_cm: { type: "number", minimum: 1 },
          weight_kg: { type: "number", minimum: 0.1 },
          species: { type: "string", enum: ["dog", "cat", "ferret"] },
        },
        required: ["length_cm", "height_cm", "width_cm", "weight_kg", "species"],
      },
    },
    {
      name: "list_routes",
      description:
        "List candidate routes origin→destination within a date window. Each route returns airline, flight_number, departure_at, pet_cargo_accepted, crate_sizes_accepted, est_price_usd.",
      input_schema: {
        type: "object",
        properties: {
          origin_airport: { type: "string" },
          destination_airport: { type: "string" },
          earliest_date: { type: "string" },
          latest_date: { type: "string" },
          crate_size: { type: "string", description: "e.g. PP50" },
        },
        required: ["origin_airport", "destination_airport", "earliest_date", "latest_date", "crate_size"],
      },
    },
    {
      name: "check_temperature_embargo",
      description:
        "Return whether the selected route falls inside the destination airline's live-animal temperature embargo window.",
      input_schema: {
        type: "object",
        properties: {
          airline: { type: "string" },
          origin_airport: { type: "string" },
          destination_airport: { type: "string" },
          departure_date: { type: "string" },
          species: { type: "string", enum: ["dog", "cat", "ferret"] },
          breed: { type: "string" },
        },
        required: ["airline", "origin_airport", "destination_airport", "departure_date", "species"],
      },
    },
    {
      name: "propose_flight",
      description:
        "Terminal: propose a feasible flight + crate combo for the consensus timeline round. Must include the size check and embargo check results.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          airline: { type: "string" },
          flight_number: { type: "string" },
          departure_at: { type: "string", description: "ISO datetime." },
          crate_size: { type: "string" },
          embargo_cleared: { type: "boolean" },
          est_price_usd: { type: "number" },
          rationale: { type: "string" },
        },
        required: [
          "case_id",
          "airline",
          "flight_number",
          "departure_at",
          "crate_size",
          "embargo_cleared",
          "rationale",
        ],
      },
    },
    {
      name: "no_route_feasible",
      description:
        "Terminal: no route in the window clears cargo + embargo + crate constraints. Routes to Orchestrator for timeline re-plan.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          next_feasible_date: { type: "string", description: "ISO date — Orchestrator may re-propose to the owner." },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["propose_flight", "no_route_feasible"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
