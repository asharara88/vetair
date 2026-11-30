// Airline & Crate — selects a pet-friendly route and sizes the IATA LAR
// container (CR-82 family) for the pet. Reads approved airlines, honors
// seasonal temperature embargoes, and emits a booking proposal for the
// owner to confirm.

import { type AgentDefinition, validateAgent } from "./types";

const CRATE_CLASSES = [
  "CR-82-100", // XS — cat, small dog
  "CR-82-200", // S
  "CR-82-300", // M
  "CR-82-400", // L
  "CR-82-500", // XL
  "CR-82-600", // XXL — custom sizing from here up
  "CR-82-CUSTOM",
] as const;

const EMBARGO_REASONS = [
  "heat_embargo",
  "cold_embargo",
  "breed_restriction",
  "seasonal_hold",
  "none",
] as const;

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Route and container selection. Picks a pet-approved flight path per IATA LAR, sizes the CR-82 container from the pet's measurements, and respects seasonal temperature embargoes.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_case",
      description: "Read the case row — corridor, target window, service_tier.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_pet_facts",
      description: "Read the pet row — species, breed, weight, measurements if present.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "list_approved_airlines",
      description: "List carriers approved for the species on the requested corridor.",
      input_schema: {
        type: "object",
        properties: {
          origin: { type: "string", description: "Origin IATA or ISO country code." },
          destination: { type: "string", description: "Destination IATA or ISO country code." },
          species: { type: "string" },
        },
        required: ["origin", "destination", "species"],
      },
    },
    {
      name: "search_flights",
      description:
        "Query flight candidates on an airline between two airports inside a window. Only returns slots that accept a live-animal booking of the requested crate class.",
      input_schema: {
        type: "object",
        properties: {
          airline_code: { type: "string" },
          origin_airport: { type: "string" },
          destination_airport: { type: "string" },
          from_date: { type: "string", description: "ISO YYYY-MM-DD." },
          to_date: { type: "string", description: "ISO YYYY-MM-DD." },
          crate_class: { type: "string", enum: [...CRATE_CLASSES] },
        },
        required: [
          "airline_code",
          "origin_airport",
          "destination_airport",
          "from_date",
          "to_date",
          "crate_class",
        ],
      },
    },
    {
      name: "check_embargo",
      description:
        "Check if a specific airline+route has a seasonal embargo on the species/breed for the proposed date window.",
      input_schema: {
        type: "object",
        properties: {
          airline_code: { type: "string" },
          origin_airport: { type: "string" },
          destination_airport: { type: "string" },
          species: { type: "string" },
          breed: { type: "string" },
          from_date: { type: "string" },
          to_date: { type: "string" },
        },
        required: [
          "airline_code",
          "origin_airport",
          "destination_airport",
          "species",
          "from_date",
          "to_date",
        ],
      },
    },
    {
      name: "size_crate",
      description:
        "Deterministic CR-82 sizing per IATA LAR: A (length nose to tail root), B (floor to elbow joint), C (width across shoulders), D (floor to top of head or ear tip, standing). Returns the smallest legal class and interior dimensions in cm.",
      input_schema: {
        type: "object",
        properties: {
          species: { type: "string" },
          breed: { type: "string" },
          weight_kg: { type: "number", minimum: 0.1 },
          a_cm: { type: "number", description: "Length from tip of nose to root of tail." },
          b_cm: { type: "number", description: "Height from floor to elbow joint while standing." },
          c_cm: { type: "number", description: "Width across the widest point of the shoulders." },
          d_cm: {
            type: "number",
            description:
              "Height from floor to top of head while standing, or to the tip of the ear for breeds with erect ears — whichever is higher.",
          },
        },
        required: ["species", "weight_kg"],
      },
    },
    {
      name: "emit_booking_proposal",
      description:
        "Terminal: write the booking proposal for the owner to confirm. Must include crate class, dimensions, carrier, flight, and the requirement codes consulted (IATA LAR, breed, embargo).",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          airline_code: { type: "string" },
          flight_number: { type: "string" },
          departure_at: { type: "string", description: "ISO-8601 with timezone." },
          arrival_at: { type: "string", description: "ISO-8601 with timezone." },
          crate_class: { type: "string", enum: [...CRATE_CLASSES] },
          interior_cm: {
            type: "object",
            properties: {
              length: { type: "number" },
              width: { type: "number" },
              height: { type: "number" },
            },
            required: ["length", "width", "height"],
          },
          price_usd: { type: "number" },
          cited_rules: { type: "array", items: { type: "string" } },
        },
        required: [
          "case_id",
          "airline_code",
          "flight_number",
          "departure_at",
          "arrival_at",
          "crate_class",
          "interior_cm",
          "cited_rules",
        ],
      },
    },
    {
      name: "fail_route",
      description:
        "Terminal: no feasible route. Use when every candidate is embargoed or outside the owner's target window.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string", enum: [...EMBARGO_REASONS] },
          detail: { type: "string" },
          earliest_feasible_date: {
            type: "string",
            description: "Next ISO date when the embargo lifts, if known.",
          },
        },
        required: ["case_id", "reason", "detail"],
      },
    },
    {
      name: "request_pet_measurements",
      description:
        "Terminal: hand off to Comms with a request for the owner to submit A/B/C/D measurements. Use when the pet row has weight but no measurements and the breed falls in the ambiguous sizing band.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          missing: {
            type: "array",
            items: { type: "string", enum: ["a_cm", "b_cm", "c_cm", "d_cm"] },
            minItems: 1,
          },
        },
        required: ["case_id", "missing"],
      },
    },
  ],
  terminal_tools: ["emit_booking_proposal", "fail_route", "request_pet_measurements"],
  budget: { max_turns: 8, max_input_tokens: 60_000 },
});
