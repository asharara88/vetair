// Airline & Crate — reasons over IATA LAR, CR-82 crate sizing, route options,
// temperature embargoes. Produces a flight + crate plan the orchestrator can
// confirm with the owner.

import { type AgentDefinition, validateAgent } from "./types";

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Reasons over IATA LAR, CR-82 crate sizing, route options and temperature embargoes. Proposes a flight + crate plan.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_pet_dimensions",
      description:
        "Read the pet's weight_kg and (if recorded) a..d dimensions used by CR-82 sizing.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_corridor_options",
      description:
        "Read airline + route options for the corridor (origin -> destination) with cargo acceptance, live-animal policy, and temperature embargo windows.",
      input_schema: {
        type: "object",
        properties: {
          origin_country: { type: "string" },
          destination_country: { type: "string" },
          target_date: { type: "string", description: "YYYY-MM-DD" },
        },
        required: ["origin_country", "destination_country"],
      },
    },
    {
      name: "compute_crate_size",
      description:
        "Deterministic helper: given a/b/c/d dimensions and weight, returns the IATA CR-82 crate class. Authoritative on sizing.",
      input_schema: {
        type: "object",
        properties: {
          length_cm: { type: "number" },
          width_cm: { type: "number" },
          height_cm: { type: "number" },
          weight_kg: { type: "number" },
        },
        required: ["length_cm", "width_cm", "height_cm", "weight_kg"],
      },
    },
    {
      name: "propose_flight_plan",
      description:
        "Terminal: propose one flight + crate plan. The orchestrator will seek owner confirmation; this is a proposal, not a booking. `cited_rules` must reference the LAR/corridor codes used.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          airline: { type: "string" },
          flight_number: { type: "string" },
          departure_date: { type: "string", description: "YYYY-MM-DD" },
          departure_airport: { type: "string" },
          arrival_airport: { type: "string" },
          crate_class: {
            type: "string",
            enum: ["XS", "S", "M", "L", "XL", "XXL", "giant"],
          },
          cited_rules: { type: "array", items: { type: "string" } },
          notes: { type: "string" },
        },
        required: [
          "case_id",
          "airline",
          "flight_number",
          "departure_date",
          "departure_airport",
          "arrival_airport",
          "crate_class",
          "cited_rules",
        ],
      },
    },
    {
      name: "no_feasible_route",
      description:
        "Terminal: no airline+route combination satisfies the window. Returns to the orchestrator for a date renegotiation.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          earliest_feasible_date: { type: "string" },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["propose_flight_plan", "no_feasible_route"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
