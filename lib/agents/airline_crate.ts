// Airline & Crate — picks the flight + cargo plan.
// Enforces IATA LAR species/breed rules, CR-82 crate sizing, route feasibility
// against temperature embargoes and cargo-hold species restrictions.
//
// Fires after compliance approves. Produces a booking plan the operator (or,
// later, an integrated cargo API) can execute.

import { type AgentDefinition, validateAgent } from "./types";

export const CARGO_HOLD_KINDS = [
  "cargo_climate_controlled",
  "cargo_live_animal",
  "cabin_in_hand",
  "cabin_under_seat",
  "checked_baggage",
] as const;

export type CargoHoldKind = (typeof CARGO_HOLD_KINDS)[number];

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Picks the flight + crate plan. Enforces IATA LAR, CR-82 sizing, embargo windows, and cabin-vs-cargo rules for the pet's species and weight.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_pet_dimensions",
      description:
        "Read the pet row + any recorded measurements so crate sizing is grounded in real numbers, not estimates.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_corridor_restrictions",
      description:
        "Read the airline_restrictions table for the corridor: temperature embargo windows, species blocks, snub-nosed breed bans.",
      input_schema: {
        type: "object",
        properties: {
          origin: { type: "string" },
          destination: { type: "string" },
          species: { type: "string" },
          breed: { type: "string" },
        },
        required: ["origin", "destination", "species"],
      },
    },
    {
      name: "search_flights",
      description:
        "Search candidate flights by corridor, date window, and cargo-hold kind. Returns airline code, flight no, dep/arr times, layover count.",
      input_schema: {
        type: "object",
        properties: {
          origin: { type: "string" },
          destination: { type: "string" },
          earliest_date: { type: "string" },
          latest_date: { type: "string" },
          hold: { type: "string", enum: [...CARGO_HOLD_KINDS] },
        },
        required: ["origin", "destination", "earliest_date", "latest_date"],
      },
    },
    {
      name: "compute_crate_size",
      description:
        "Compute the IATA-compliant crate size (CR-82 code and internal dimensions) for the pet's recorded length/height/weight.",
      input_schema: {
        type: "object",
        properties: {
          species: { type: "string" },
          length_cm: { type: "number" },
          height_cm: { type: "number" },
          weight_kg: { type: "number" },
        },
        required: ["species", "length_cm", "height_cm", "weight_kg"],
      },
    },
    {
      name: "emit_booking_plan",
      description:
        "Terminal: propose a concrete booking plan the operator will execute. One primary flight; up to two fallbacks on the same corridor.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          primary: {
            type: "object",
            properties: {
              airline_code: { type: "string" },
              flight_no: { type: "string" },
              depart_at: { type: "string" },
              arrive_at: { type: "string" },
              hold: { type: "string", enum: [...CARGO_HOLD_KINDS] },
              crate_code: { type: "string" },
              estimated_cost_usd: { type: "number" },
            },
            required: [
              "airline_code",
              "flight_no",
              "depart_at",
              "hold",
              "crate_code",
            ],
          },
          fallbacks: {
            type: "array",
            maxItems: 2,
            items: {
              type: "object",
              properties: {
                airline_code: { type: "string" },
                flight_no: { type: "string" },
                depart_at: { type: "string" },
                hold: { type: "string", enum: [...CARGO_HOLD_KINDS] },
                reason: { type: "string" },
              },
              required: ["airline_code", "flight_no", "depart_at", "hold"],
            },
          },
          embargo_notes: { type: "string" },
        },
        required: ["case_id", "primary"],
      },
    },
    {
      name: "request_crate_measurements",
      description:
        "Terminal: pet dimensions are missing or stale. Ask the owner via Comms for the measurements needed to size a crate.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          missing: {
            type: "array",
            items: {
              type: "string",
              enum: ["length_cm", "height_cm", "weight_kg"],
            },
            minItems: 1,
          },
        },
        required: ["case_id", "missing"],
      },
    },
    {
      name: "fail_booking",
      description:
        "Terminal: no feasible plan exists (embargo covers the full window, snub-nosed ban, no cargo space). Escalates to operator.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          suggested_alternative: { type: "string" },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: [
    "emit_booking_plan",
    "request_crate_measurements",
    "fail_booking",
  ],
  budget: { max_turns: 6, max_input_tokens: 60_000 },
});
