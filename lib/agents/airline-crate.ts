// Airline & Crate — selects a cargo-capable flight for the corridor and
// matches the pet to a CR-82-compliant crate size. Checks temperature
// embargoes for the booking window (summer/winter bans on snub-nosed
// breeds, airline-specific ground temp limits).
//
// Fulfillment phase; runs after Vet Network has proposed appointments and
// an earliest_legal_departure exists on the case.

import { type AgentDefinition, validateAgent } from "./types";

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "fulfillment",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Books the transport leg. Picks a cargo-capable flight that clears IATA LAR + any temperature embargo, sizes the crate per CR-82 using the pet's measurements, proposes a route to the operator.",
  prompt_path: "lib/prompts/airline-crate.md",
  tools: [
    {
      name: "read_pet_dimensions",
      description:
        "Return pet weight + A/B/C/D measurements used for CR-82 sizing. Flags missing measurements.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "size_crate",
      description:
        "Deterministic CR-82 sizing. Returns the minimum internal L x W x H and the IATA container reference (R1..R7).",
      input_schema: {
        type: "object",
        properties: {
          species: { type: "string", enum: ["dog", "cat", "ferret"] },
          weight_kg: { type: "number", minimum: 0.1, maximum: 100 },
          A_cm: { type: "number" },
          B_cm: { type: "number" },
          C_cm: { type: "number" },
          D_cm: { type: "number" },
        },
        required: ["species", "weight_kg", "A_cm", "B_cm", "C_cm", "D_cm"],
      },
    },
    {
      name: "search_cargo_routes",
      description:
        "Return cargo-capable flights for the corridor in the window. Each result includes airline, aircraft, connection count, ground temperature constraints and estimated cost band.",
      input_schema: {
        type: "object",
        properties: {
          origin_airport: { type: "string" },
          destination_airport: { type: "string" },
          earliest_departure: { type: "string", description: "ISO date" },
          latest_departure: { type: "string", description: "ISO date" },
          species: { type: "string" },
          crate_reference: { type: "string" },
        },
        required: ["origin_airport", "destination_airport", "earliest_departure", "latest_departure", "species", "crate_reference"],
      },
    },
    {
      name: "check_embargo",
      description:
        "Return embargo rules in effect on the given date for airline + corridor (snub-nosed breed bans, summer/winter heat rules, holiday bans).",
      input_schema: {
        type: "object",
        properties: {
          airline: { type: "string" },
          corridor: { type: "string" },
          date: { type: "string" },
          breed: { type: "string" },
        },
        required: ["airline", "corridor", "date"],
      },
    },
    {
      name: "propose_booking",
      description:
        "Terminal: record a concrete flight + crate recommendation and notify the operator to book.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          airline: { type: "string" },
          flight_number: { type: "string" },
          departure_at: { type: "string", description: "ISO datetime" },
          crate_reference: { type: "string" },
          crate_internal_cm: {
            type: "object",
            properties: {
              L: { type: "number" },
              W: { type: "number" },
              H: { type: "number" },
            },
            required: ["L", "W", "H"],
          },
          estimated_cost_usd: { type: "number" },
          notes: { type: "string" },
        },
        required: ["case_id", "airline", "flight_number", "departure_at", "crate_reference"],
      },
    },
    {
      name: "no_viable_route",
      description:
        "Terminal: no flight in the window clears embargo + capacity + crate constraints. Hands to exception_handler.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["propose_booking", "no_viable_route"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
