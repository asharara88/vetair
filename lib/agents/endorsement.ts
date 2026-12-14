// Endorsement — the official stamp/endorsement step.
// Lands a health certificate at the destination's endorsing authority
// (MOCCAE for UAE outbound, APHA for UK, USDA-APHIS for US, etc.) inside
// the strict 7–10 day pre-flight window, with courier tracking.
//
// Runs after airline_crate has locked a departure date. If the window closes
// before endorsement lands, the case needs rebooking — this agent surfaces
// that back to the orchestrator rather than silently proceeding.

import { type AgentDefinition, validateAgent } from "./types";
import { requestDocumentTool } from "./shared-tools";

export const ENDORSING_AUTHORITIES = [
  "MOCCAE",
  "APHA",
  "USDA_APHIS",
  "CFIA",
  "AQIS",
  "OTHER",
] as const;

export type EndorsingAuthority = (typeof ENDORSING_AUTHORITIES)[number];

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement Desk",
  description:
    "Lands the pre-flight endorsement with the destination authority inside the 7-10 day window. Books courier legs and tracks acceptance.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_departure_plan",
      description:
        "Read the airline_crate plan for the case so endorsement is timed against the LOCKED departure, not target_date.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_health_cert",
      description:
        "Read the pre-export health certificate document (classification=health_certificate) and its issuance date.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_endorsement_rules",
      description:
        "Read the endorsement-specific rows of country_rules for the corridor: authority, window, required attachments, courier mode.",
      input_schema: {
        type: "object",
        properties: {
          origin: { type: "string" },
          destination: { type: "string" },
          species: { type: "string" },
        },
        required: ["origin", "destination", "species"],
      },
    },
    {
      name: "emit_endorsement_plan",
      description:
        "Terminal: schedule the endorsement submission with authority, submission_at timestamp inside the window, and the courier leg(s).",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: { type: "string", enum: [...ENDORSING_AUTHORITIES] },
          submission_at: { type: "string" },
          courier_mode: {
            type: "string",
            enum: ["in_person", "courier_pickup", "e_submission"],
          },
          courier_tracking_hint: { type: "string" },
          cited_rules: { type: "array", items: { type: "string" } },
        },
        required: [
          "case_id",
          "authority",
          "submission_at",
          "courier_mode",
          "cited_rules",
        ],
      },
    },
    requestDocumentTool([
      "rabies",
      "microchip",
      "passport",
      "vet_records",
      "import_permit",
      "endorsement",
    ]),
    {
      name: "fail_endorsement",
      description:
        "Terminal: the 7-10 day window has closed or no authority covers the corridor. Escalates and flags the departure as at-risk.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          suggested_reschedule: { type: "string" },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: [
    "emit_endorsement_plan",
    "request_document",
    "fail_endorsement",
  ],
  budget: { max_turns: 5, max_input_tokens: 40_000 },
});
