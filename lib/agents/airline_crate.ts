// Airline & Crate — resolves IATA LAR carrier rules, sizes the CR-82 crate
// to the pet, and selects a route that clears cargo embargoes and temperature
// windows. One decision, one terminal: either a booked itinerary or a reason
// the corridor isn't flyable in the owner's window.

import { type AgentDefinition, validateAgent } from "./types";

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Resolves IATA LAR carrier rules, sizes the CR-82 crate to the pet, and picks a route that clears cargo embargoes and temperature windows.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_pet_facts",
      description: "Read the pet's weight, measurements, and breed (for snub-nose embargo lookup).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "size_crate",
      description:
        "Compute the IATA CR-82 crate interior dimensions from pet measurements. Returns the minimum internal L×W×H and the nearest commercial crate SKU.",
      input_schema: {
        type: "object",
        properties: {
          length_cm: { type: "number", description: "Nose to tail base" },
          height_cm: { type: "number", description: "Top of head to floor, standing" },
          width_cm: { type: "number", description: "Widest point, shoulder" },
          leg_length_cm: { type: "number", description: "Floor to elbow" },
        },
        required: ["length_cm", "height_cm", "width_cm"],
      },
    },
    {
      name: "list_routes",
      description:
        "List cargo-capable routes between origin and destination for the target window. Filters out carriers that don't accept the pet's species/breed and routes with temperature embargoes active.",
      input_schema: {
        type: "object",
        properties: {
          origin_airport: { type: "string", description: "IATA 3-letter" },
          destination_airport: { type: "string", description: "IATA 3-letter" },
          species: { type: "string" },
          breed: { type: "string" },
          target_date: { type: "string", description: "ISO YYYY-MM-DD" },
          window_days: { type: "integer", minimum: 0, maximum: 30 },
        },
        required: ["origin_airport", "destination_airport", "species", "target_date"],
      },
    },
    {
      name: "read_temperature_forecast",
      description: "Read the tarmac temperature forecast for an airport on a date — used to flag heat embargoes.",
      input_schema: {
        type: "object",
        properties: {
          airport: { type: "string" },
          date: { type: "string", description: "ISO YYYY-MM-DD" },
        },
        required: ["airport", "date"],
      },
    },
    {
      name: "propose_itinerary",
      description:
        "Non-terminal: draft an itinerary to the case timeline for consensus. Orchestrator checks it against vet_network + endorsement windows before confirming.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          carrier: { type: "string" },
          flight_number: { type: "string" },
          depart_at: { type: "string", description: "ISO 8601 with tz" },
          arrive_at: { type: "string" },
          origin_airport: { type: "string" },
          destination_airport: { type: "string" },
          crate_sku: { type: "string" },
          price_usd: { type: "number" },
        },
        required: ["case_id", "carrier", "flight_number", "depart_at", "origin_airport", "destination_airport", "crate_sku"],
      },
    },
    {
      name: "book_itinerary",
      description:
        "Terminal: commit the itinerary. Writes to flight_bookings and transitions the case to `booking` state.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          carrier: { type: "string" },
          flight_number: { type: "string" },
          depart_at: { type: "string" },
          crate_sku: { type: "string" },
        },
        required: ["case_id", "carrier", "flight_number", "depart_at", "crate_sku"],
      },
    },
    {
      name: "no_feasible_route",
      description:
        "Terminal: no carrier + window combination is viable. Orchestrator loops back to the owner with the earliest feasible target date.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          earliest_feasible_date: { type: "string", description: "ISO YYYY-MM-DD or null if indefinite" },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["book_itinerary", "no_feasible_route"],
  budget: { max_turns: 8, max_input_tokens: 40_000 },
});
