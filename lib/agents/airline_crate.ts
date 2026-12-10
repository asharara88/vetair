// Airline & Crate — route selection + IATA LAR crate sizing + temperature
// embargo checks. Runs after vet_network commits a schedule and the
// endorsement window is known, so travel-date arithmetic is stable.

import { type AgentDefinition, validateAgent } from "./types";

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Selects a route that respects IATA LAR, CR-82 crate sizing, species-specific carrier rules, and temperature embargoes. Books cargo or in-cabin hold against the vet-schedule-anchored travel window.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_travel_window",
      description:
        "Read the committed vet schedule, earliest_legal_departure, and owner target_date. Returns the feasible booking window.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "list_routes",
      description:
        "List candidate cargo routes for the corridor on a given date, with per-leg carrier, aircraft, stops, and live/pet acceptance flag.",
      input_schema: {
        type: "object",
        properties: {
          origin_iata: { type: "string" },
          destination_iata: { type: "string" },
          date: { type: "string", description: "ISO date." },
          species: { type: "string" },
        },
        required: ["origin_iata", "destination_iata", "date", "species"],
      },
    },
    {
      name: "compute_crate_size",
      description:
        "Compute minimum IATA LAR CR-82 crate interior (L×W×H cm) from pet dimensions. Snout-to-tail-base length, height-to-shoulder, and widest-point width are required.",
      input_schema: {
        type: "object",
        properties: {
          species: { type: "string" },
          length_cm: { type: "number" },
          height_cm: { type: "number" },
          width_cm: { type: "number" },
        },
        required: ["species", "length_cm", "height_cm", "width_cm"],
      },
    },
    {
      name: "check_temperature_embargo",
      description:
        "Check the carrier's live-animal temperature embargo for the route and date. Returns an embargo verdict with the tarmac forecast at each leg.",
      input_schema: {
        type: "object",
        properties: {
          route_id: { type: "string" },
          date: { type: "string" },
          species: { type: "string" },
          breed: { type: "string", description: "Flagged separately — brachycephalic breeds have tighter embargoes." },
        },
        required: ["route_id", "date", "species"],
      },
    },
    {
      name: "emit_flight_plan",
      description:
        "Terminal: commit a route + crate spec + booking class as the case's flight plan. Must include all IATA LAR citations touched.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          route_id: { type: "string" },
          departure_at: { type: "string", description: "ISO date-time." },
          arrival_at: { type: "string", description: "ISO date-time." },
          booking_class: { type: "string", enum: ["cargo", "manifest_cargo", "in_cabin", "excess_baggage"] },
          crate: {
            type: "object",
            properties: {
              interior_length_cm: { type: "number" },
              interior_width_cm: { type: "number" },
              interior_height_cm: { type: "number" },
              model: { type: "string" },
            },
            required: ["interior_length_cm", "interior_width_cm", "interior_height_cm"],
          },
          cited_rules: {
            type: "array",
            items: { type: "string" },
            description: "requirement_codes from the assessment plus any IATA LAR section cited.",
          },
        },
        required: ["case_id", "route_id", "departure_at", "arrival_at", "booking_class", "crate", "cited_rules"],
      },
    },
    {
      name: "propose_alternates",
      description:
        "Terminal: route is viable only on alternate dates or with a route change the owner must approve. Routes through Comms with options.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          alternates: {
            type: "array",
            items: {
              type: "object",
              properties: {
                route_id: { type: "string" },
                departure_at: { type: "string" },
                reason: { type: "string" },
              },
              required: ["route_id", "departure_at", "reason"],
            },
            minItems: 1,
          },
        },
        required: ["case_id", "alternates"],
      },
    },
    {
      name: "fail_routing",
      description:
        "Terminal: no viable route in the window — embargo, carrier refusal, aircraft change, breed restriction. Escalates with a specific reason.",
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
  terminal_tools: ["emit_flight_plan", "propose_alternates", "fail_routing"],
  budget: { max_turns: 8, max_input_tokens: 60_000 },
});
