// Endorsement — 10-day pre-flight window, MOCCAE/APHA packet submission,
// courier tracking back to the owner. Operates on a confirmed routing plan
// and flight date; emits a timed submission plan or fails with a reason.

import { type AgentDefinition, validateAgent } from "./types";

const AUTHORITY_ENUM = [
  "UAE_MOCCAE",
  "US_APHIS",
  "UK_APHA",
  "EU_TRACES",
  "AU_DAFF",
  "SG_AVS",
  "OTHER",
] as const;

const PACKET_PART_ENUM = [
  "health_certificate",
  "rabies_certificate",
  "microchip_record",
  "titer_report",
  "import_permit",
  "owner_declaration",
  "crate_photo",
  "flight_confirmation",
] as const;

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement",
  description:
    "Computes the pre-flight endorsement window, assembles the authority packet, and tracks courier return. Hard-binds submission dates to the flight date.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_routing_plan",
      description:
        "Read the committed routing plan (carrier, flight_date, origin_iata, destination_iata).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_endorsement_requirements",
      description:
        "Read the authority, pre-flight window (min/max days), required packet parts, and courier service rules for this corridor.",
      input_schema: {
        type: "object",
        properties: {
          origin_country: { type: "string" },
          destination_country: { type: "string" },
          species: { type: "string" },
        },
        required: ["origin_country", "destination_country", "species"],
      },
    },
    {
      name: "read_packet_sources",
      description:
        "Read the existing documents and bookings that will populate the packet (vet appointment ids, uploaded certs).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "compute_submission_window",
      description:
        "Deterministic helper: given flight_date, window_min_days and window_max_days, return { earliest_submit, latest_submit, recommended_submit } ISO dates.",
      input_schema: {
        type: "object",
        properties: {
          flight_date: { type: "string" },
          window_min_days: { type: "integer", minimum: 1, maximum: 30 },
          window_max_days: { type: "integer", minimum: 1, maximum: 30 },
        },
        required: ["flight_date", "window_min_days", "window_max_days"],
      },
    },
    {
      name: "emit_endorsement_plan",
      description:
        "Terminal: write the endorsement plan — authority, submission date, packet manifest, courier service. All packet parts must be sourced (uploaded or booked).",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: { type: "string", enum: [...AUTHORITY_ENUM] },
          submission_date: { type: "string" },
          packet: {
            type: "array",
            items: {
              type: "object",
              properties: {
                part: { type: "string", enum: [...PACKET_PART_ENUM] },
                source_id: {
                  type: "string",
                  description:
                    "Document id, appointment id, or `pending` if blocked on a prerequisite.",
                },
              },
              required: ["part", "source_id"],
            },
            minItems: 1,
          },
          courier_service: { type: "string" },
          courier_tracking_hint: {
            type: "string",
            description:
              "The identifier shape the courier will emit (e.g. `ARMEX-XXXXXXXXX`). Optional.",
          },
        },
        required: [
          "case_id",
          "authority",
          "submission_date",
          "packet",
          "courier_service",
        ],
      },
    },
    {
      name: "request_document",
      description:
        "Terminal: ask the owner via Comms for a packet part that is not yet on file (e.g. owner declaration signature).",
      input_schema: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: [
              "rabies",
              "microchip",
              "passport",
              "vet_records",
              "import_permit",
              "owner_declaration",
              "crate_photo",
            ],
          },
        },
        required: ["kind"],
      },
    },
    {
      name: "escalate_to_human",
      description:
        "Terminal: escalate. Use when the authority's window cannot be met (flight_date too close), the authority is `OTHER`, or a required packet part has no path to completion.",
      input_schema: {
        type: "object",
        properties: { reason: { type: "string" } },
        required: ["reason"],
      },
    },
  ],
  terminal_tools: [
    "emit_endorsement_plan",
    "request_document",
    "escalate_to_human",
  ],
  budget: { max_turns: 6, max_input_tokens: 50_000 },
});
