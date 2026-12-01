// Airline & Crate — selects an airline, route, and IATA LAR Container
// Requirement (CR-82 series) crate size for the pet. Flags temperature
// embargoes, breed restrictions, and cargo-only requirements for the
// Orchestrator's consensus timeline loop.

import { type AgentDefinition, validateAgent } from "./types";

const CABIN_CLASSES = ["cabin", "cargo", "excess_baggage"] as const;

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Selects airline + route, sizes the IATA LAR CR-82 crate from pet measurements, and flags temperature embargoes and breed restrictions. Proposes a flight date for the timeline consensus.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_case",
      description: "Read the case row (corridor, target_date, owner airport of origin).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_pet_measurements",
      description:
        "Read the pet row: species, breed, weight_kg, and any extracted dimensions (length_cm, height_cm) from documents. Required for CR-82 sizing.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "search_routes",
      description:
        "Query airline_routes for the corridor on and around the target_date. Returns candidate flights with airline, cabin eligibility, and current temperature embargo status.",
      input_schema: {
        type: "object",
        properties: {
          origin_airport: { type: "string" },
          destination_airport: { type: "string" },
          earliest_date: { type: "string", description: "ISO YYYY-MM-DD" },
          latest_date: { type: "string", description: "ISO YYYY-MM-DD" },
        },
        required: ["origin_airport", "destination_airport", "earliest_date", "latest_date"],
      },
    },
    {
      name: "size_crate",
      description:
        "Compute the IATA LAR CR-82 crate size letter (A–L) from pet length_cm, height_cm, and whether the pet is a brachycephalic breed. Returns the crate letter, interior dims, and any oversize warnings.",
      input_schema: {
        type: "object",
        properties: {
          length_cm: { type: "number" },
          height_cm: { type: "number" },
          breed: { type: "string" },
          species: { type: "string" },
        },
        required: ["length_cm", "height_cm", "species"],
      },
    },
    {
      name: "emit_flight_plan",
      description:
        "Terminal: emit the proposed flight plan. Includes airline, flight number, date, cabin class, and crate size letter.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          airline: { type: "string" },
          flight_number: { type: "string" },
          proposed_date: { type: "string", description: "ISO YYYY-MM-DD" },
          cabin_class: { type: "string", enum: [...CABIN_CLASSES] },
          crate_size: { type: "string", description: "IATA LAR CR-82 letter (A–L)." },
          cites: {
            type: "array",
            items: { type: "string" },
            description: "requirement_codes the plan satisfies (e.g. breed-restriction, temperature embargo).",
          },
          notes: { type: "string" },
        },
        required: ["case_id", "airline", "flight_number", "proposed_date", "cabin_class", "crate_size", "cites"],
      },
    },
    {
      name: "fail_flight_plan",
      description:
        "Terminal: abort. Use when no flight in the target window is feasible — temperature embargo, breed banned on the corridor, or no cargo capacity.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          blocking_rules: { type: "array", items: { type: "string" } },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["emit_flight_plan", "fail_flight_plan"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});

export const AIRLINE_CRATE_CABIN_CLASSES = CABIN_CLASSES;
