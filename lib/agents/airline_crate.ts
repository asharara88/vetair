// Airline & Crate — IATA LAR CR-82 crate sizing, route selection against the
// approved-carrier list, temperature-embargo checks. Reads pet measurements,
// corridor, and target window; emits a routing plan or fails with a reason.
// Does not price or book; booking lives downstream.

import { type AgentDefinition, validateAgent } from "./types";

const CABIN_CLASS_ENUM = ["cabin", "checked", "manifest_cargo"] as const;

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "IATA LAR compliance: CR-82 crate sizing, route selection against approved carriers, and temperature-embargo checks. Emits a single routing plan or fails with a reason.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_pet_measurements",
      description:
        "Read the pet row plus any measurement records (weight_kg, length_cm, height_cm, chest_width_cm).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_case_window",
      description:
        "Read origin + destination airports, target_date, and earliest_legal_departure for this case.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "compute_crate_size",
      description:
        "Deterministic helper: apply the IATA LAR CR-82 formula (A = length tip-of-nose to base-of-tail, B = height floor-to-elbow, C = width across shoulders, D = height standing nose-to-ground). Returns the minimum internal L×W×H in cm and the standard IATA crate code that satisfies it.",
      input_schema: {
        type: "object",
        properties: {
          length_cm: { type: "number" },
          elbow_height_cm: { type: "number" },
          shoulder_width_cm: { type: "number" },
          standing_height_cm: { type: "number" },
        },
        required: [
          "length_cm",
          "elbow_height_cm",
          "shoulder_width_cm",
          "standing_height_cm",
        ],
      },
    },
    {
      name: "search_routes",
      description:
        "Query the approved-carrier routing table for flights from origin to destination inside the travel window.",
      input_schema: {
        type: "object",
        properties: {
          origin_iata: { type: "string" },
          destination_iata: { type: "string" },
          travel_window_start: { type: "string" },
          travel_window_end: { type: "string" },
          species: { type: "string" },
          crate_code: { type: "string" },
        },
        required: [
          "origin_iata",
          "destination_iata",
          "travel_window_start",
          "travel_window_end",
        ],
      },
    },
    {
      name: "check_embargo",
      description:
        "Deterministic helper: check whether a given carrier has an active temperature, breed, or species embargo on the proposed date against this corridor.",
      input_schema: {
        type: "object",
        properties: {
          carrier: { type: "string" },
          origin_iata: { type: "string" },
          destination_iata: { type: "string" },
          date: { type: "string" },
          species: { type: "string" },
          breed: { type: "string" },
        },
        required: ["carrier", "origin_iata", "destination_iata", "date"],
      },
    },
    {
      name: "emit_routing_plan",
      description:
        "Terminal: write the routing plan — one carrier, one routing (direct or single-transit), crate code, cabin class, flight date.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          carrier: { type: "string" },
          flight_number: { type: "string" },
          flight_date: { type: "string" },
          origin_iata: { type: "string" },
          destination_iata: { type: "string" },
          transit_iata: { type: "string" },
          crate_code: {
            type: "string",
            description:
              "IATA PP-series code (PP10..PP100) or custom cm dims if non-standard.",
          },
          cabin_class: { type: "string", enum: [...CABIN_CLASS_ENUM] },
          embargo_checks_passed: {
            type: "array",
            items: { type: "string" },
            description: "List of embargo check names that passed for this routing.",
          },
        },
        required: [
          "case_id",
          "carrier",
          "flight_date",
          "origin_iata",
          "destination_iata",
          "crate_code",
          "cabin_class",
        ],
      },
    },
    {
      name: "request_measurements",
      description:
        "Terminal: ask the owner via Comms for the missing measurement (the four CR-82 dimensions). Use when pet row lacks them.",
      input_schema: {
        type: "object",
        properties: {
          missing: {
            type: "array",
            items: {
              type: "string",
              enum: [
                "length_cm",
                "elbow_height_cm",
                "shoulder_width_cm",
                "standing_height_cm",
                "weight_kg",
              ],
            },
            minItems: 1,
          },
        },
        required: ["missing"],
      },
    },
    {
      name: "fail_routing",
      description:
        "Terminal: abort. Use when the window contains no feasible approved route, or an active embargo blocks every carrier.",
      input_schema: {
        type: "object",
        properties: { reason: { type: "string" } },
        required: ["reason"],
      },
    },
  ],
  terminal_tools: ["emit_routing_plan", "request_measurements", "fail_routing"],
  budget: { max_turns: 6, max_input_tokens: 50_000 },
});
