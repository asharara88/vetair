// Endorsement — times and submits the official veterinary endorsement
// inside the destination's 7–10 day pre-flight window. Handles MOCCAE
// (UAE outbound), APHA (UK outbound), USDA/APHIS (US outbound), and
// tracks the courier leg back to the owner.

import { type AgentDefinition, validateAgent } from "./types";

const AUTHORITIES = [
  "MOCCAE", // United Arab Emirates
  "APHA", // United Kingdom
  "APHIS", // United States (USDA)
  "AQIS", // Australia
  "CFIA", // Canada
] as const;

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement Team",
  description:
    "Times the official veterinary endorsement inside the 7–10 day pre-flight window, submits to the correct authority (MOCCAE/APHA/APHIS), and tracks courier return.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_case",
      description: "Read the case — origin, destination, booked departure date.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_documents",
      description: "Read the documents linked to the case to confirm the health certificate has been signed by the official vet.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_booking",
      description: "Read the booked flight so the submission timing matches the real departure.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "compute_window",
      description:
        "Deterministic: given a departure date and an authority, return the earliest and latest submission dates.",
      input_schema: {
        type: "object",
        properties: {
          departure_date: { type: "string", description: "ISO YYYY-MM-DD." },
          authority: { type: "string", enum: [...AUTHORITIES] },
        },
        required: ["departure_date", "authority"],
      },
    },
    {
      name: "submit_endorsement",
      description:
        "Terminal: submit the signed health certificate + supporting documents to the authority. Writes an endorsement_submissions row and dispatches a Comms confirmation task to the owner.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: { type: "string", enum: [...AUTHORITIES] },
          document_ids: {
            type: "array",
            items: { type: "string" },
            minItems: 1,
            description: "Documents attached to the submission (health cert + supporting).",
          },
          submitted_at: { type: "string", description: "ISO-8601 timestamp." },
          cited_rules: { type: "array", items: { type: "string" } },
        },
        required: ["case_id", "authority", "document_ids", "submitted_at", "cited_rules"],
      },
    },
    {
      name: "record_tracking",
      description:
        "Attach a courier tracking reference to an open submission so the audit trail is complete. Non-terminal; the loop may still end in the same turn via another tool.",
      input_schema: {
        type: "object",
        properties: {
          submission_id: { type: "string" },
          courier: { type: "string" },
          tracking_ref: { type: "string" },
          expected_return_at: { type: "string", description: "ISO YYYY-MM-DD." },
        },
        required: ["submission_id", "courier", "tracking_ref"],
      },
    },
    {
      name: "defer_until",
      description:
        "Terminal: yield until the submission window opens. Use when the departure is further out than the authority's earliest submission date.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          earliest_submit_date: { type: "string", description: "ISO YYYY-MM-DD." },
          reason: { type: "string" },
        },
        required: ["case_id", "earliest_submit_date", "reason"],
      },
    },
    {
      name: "fail_submission",
      description:
        "Terminal: abort. Use when prerequisites are missing (unsigned health cert, past-dated vaccines, courier unavailable).",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          missing: {
            type: "array",
            items: { type: "string" },
            description: "Specific document types or requirement_codes that are blocking.",
          },
        },
        required: ["case_id", "reason"],
      },
    },
  ],
  terminal_tools: ["submit_endorsement", "defer_until", "fail_submission"],
  budget: { max_turns: 6, max_input_tokens: 50_000 },
});
