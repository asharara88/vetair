// Endorsement — drives the 7–10 day pre-flight endorsement window:
// schedules the vet exam, assembles the submission package for the ORIGIN
// country's export-endorsing authority (USDA for US exports, APHA for UK
// exports, MOCCAE for UAE exports, …), hands it to the courier, and tracks
// it until the stamped certificate is back in hand. The destination country's
// rules set the WINDOW length; the origin country's authority does the
// endorsement itself.

import { type AgentDefinition, validateAgent } from "./types";

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement",
  description:
    "Drives the 7–10 day pre-flight endorsement window: schedules the vet visit, prepares MOCCAE/APHA submission, and tracks the courier.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_case_bookings",
      description:
        "Read the vet appointments and flight itinerary already booked for the case. Returns null for either if not yet set.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "compute_endorsement_window",
      description:
        "Compute the legal endorsement window the destination country's import rules impose. Returns `{ earliest, latest }` in ISO YYYY-MM-DD, relative to the flight date. (The window is destination-set; the submission still goes to the origin's authority.)",
      input_schema: {
        type: "object",
        properties: {
          destination_country: { type: "string" },
          flight_date: { type: "string" },
        },
        required: ["destination_country", "flight_date"],
      },
    },
    {
      name: "read_endorsement_package",
      description:
        "Read the documents already attached to the case and report which endorsement-package items are present or missing.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "submit_to_authority",
      description:
        "Non-terminal: submit the endorsement package to the ORIGIN country's export-endorsing authority (e.g. USDA for US exports, APHA for UK exports, MOCCAE for UAE exports). Electronic where available, courier where not. Returns a submission_ref.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: {
            type: "string",
            description: "Origin-country export-endorsing authority — never the destination's import regulator.",
            enum: ["USDA", "APHA", "MOCCAE", "AQSIQ", "CFIA"],
          },
          submission_method: { type: "string", enum: ["electronic", "courier"] },
          courier: { type: "string" },
          tracking_number: { type: "string" },
        },
        required: ["case_id", "authority", "submission_method"],
      },
    },
    {
      name: "read_submission_status",
      description: "Poll the authority / courier for the submission status.",
      input_schema: {
        type: "object",
        properties: { submission_ref: { type: "string" } },
        required: ["submission_ref"],
      },
    },
    {
      name: "confirm_endorsement",
      description:
        "Terminal: endorsed certificate is back in hand. Writes the stamped-cert document to the case and transitions it toward `transit`.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          certificate_document_id: { type: "string" },
          endorsed_at: { type: "string", description: "ISO 8601" },
        },
        required: ["case_id", "certificate_document_id", "endorsed_at"],
      },
    },
    {
      name: "missing_endorsement_input",
      description:
        "Terminal: the submission can't go out because an input is missing (vet exam not yet done, flight not yet booked, incomplete documents). Orchestrator decides who to dispatch next.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          missing: {
            type: "array",
            items: {
              type: "string",
              enum: [
                "vet_exam",
                "flight_booking",
                "rabies_cert",
                "titer_result",
                "microchip_record",
                "import_permit",
              ],
            },
            minItems: 1,
          },
        },
        required: ["case_id", "missing"],
      },
    },
    {
      name: "endorsement_rejected",
      description:
        "Terminal: authority rejected the submission. Orchestrator reroutes — usually back to vet_network for a corrected exam.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: { type: "string" },
          rejection_reason: { type: "string" },
        },
        required: ["case_id", "authority", "rejection_reason"],
      },
    },
  ],
  terminal_tools: ["confirm_endorsement", "missing_endorsement_input", "endorsement_rejected"],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
