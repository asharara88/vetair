// Airline & Crate — books the aircraft side.
// Applies IATA LAR carrier rules, CR-82 crate sizing from pet dimensions,
// route feasibility and seasonal temperature embargoes. Dispatched after
// the vet slate is accepted and compliance has emitted `approved` or
// `pending` with no hard blockers remaining.

import { type AgentDefinition, validateAgent } from "./types";

export const AIRLINE_CRATE: AgentDefinition = validateAgent({
  name: "airline_crate",
  type: "airline_crate",
  model: "claude-sonnet-4-6",
  user_facing_label: "Airline & Crate",
  description:
    "Books the aircraft side. Applies IATA LAR carrier rules, CR-82 crate sizing, route feasibility and seasonal temperature embargoes.",
  prompt_path: "lib/prompts/airline_crate.md",
  tools: [
    {
      name: "read_case_bundle",
      description:
        "Read case + pet (species, breed, weight_kg, height_cm, length_cm) + owner locale + latest assessment.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "size_crate",
      description:
        "Compute the IATA CR-82 crate size for the pet from its measurements. Returns recommended inner dimensions and the standard IATA container code.",
      input_schema: {
        type: "object",
        properties: {
          species: { type: "string" },
          weight_kg: { type: "number", minimum: 0 },
          length_cm: { type: "number", minimum: 0 },
          height_cm: { type: "number", minimum: 0 },
          width_cm: { type: "number", minimum: 0 },
        },
        required: ["species", "weight_kg"],
      },
    },
    {
      name: "list_routes",
      description:
        "List candidate routes between the corridor endpoints for a date. Each route carries the airlines that honor live-animal cargo on that leg and the current temperature embargo window.",
      input_schema: {
        type: "object",
        properties: {
          origin: { type: "string" },
          destination: { type: "string" },
          target_date: { type: "string", description: "ISO YYYY-MM-DD" },
        },
        required: ["origin", "destination", "target_date"],
      },
    },
    {
      name: "check_breed_carrier_policy",
      description:
        "Check whether the chosen carrier accepts the pet's breed (snub-nose policy, breed bans). Returns ok | blocked with reason.",
      input_schema: {
        type: "object",
        properties: {
          carrier: { type: "string" },
          species: { type: "string" },
          breed: { type: "string" },
        },
        required: ["carrier", "species", "breed"],
      },
    },
    {
      name: "propose_booking",
      description:
        "Terminal: emit the proposed flight + crate booking. Must include the IATA crate code, the full route, and a cited reason for the carrier choice.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          flight_date: { type: "string" },
          carrier: { type: "string" },
          route: { type: "array", items: { type: "string" }, description: "IATA airport codes in order" },
          crate: {
            type: "object",
            properties: {
              iata_code: { type: "string" },
              inner_length_cm: { type: "number" },
              inner_width_cm: { type: "number" },
              inner_height_cm: { type: "number" },
            },
            required: ["iata_code"],
          },
          reason: { type: "string" },
        },
        required: ["case_id", "flight_date", "carrier", "route", "crate", "reason"],
      },
    },
    {
      name: "fail_embargo",
      description:
        "Terminal: all candidate flights fall inside an active temperature embargo. Propose the next clear date.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          next_clear_date: { type: "string" },
        },
        required: ["case_id", "reason", "next_clear_date"],
      },
    },
    {
      name: "fail_breed_ban",
      description:
        "Terminal: every candidate carrier refuses the breed. Escalate to human.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          breed: { type: "string" },
          carriers_tried: { type: "array", items: { type: "string" } },
        },
        required: ["case_id", "breed", "carriers_tried"],
      },
    },
  ],
  terminal_tools: ["propose_booking", "fail_embargo", "fail_breed_ban"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
