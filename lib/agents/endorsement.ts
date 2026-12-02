// Endorsement — pre-flight health-certificate endorsement. Hits the 7–10 day
// window: submits to the origin country's veterinary authority (MOCCAE in UAE,
// APHA in UK, USDA-APHIS in US) and tracks the courier until it clears.

import { type AgentDefinition, validateAgent } from "./types";

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement",
  description:
    "Submits the pre-flight health certificate to the origin veterinary authority and tracks the courier until endorsement clears.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_case",
      description:
        "Read the case row (target_date, origin, destination, earliest_legal_departure) plus the latest assessment.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_documents",
      description:
        "Read all documents on the case so you can confirm the vet health certificate is on file before submitting for endorsement.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "compute_window",
      description:
        "Deterministic: compute the endorsement window given a departure_date and the origin country's rule (defaults to [departure-10, departure-2]).",
      input_schema: {
        type: "object",
        properties: {
          departure_date: { type: "string" },
          origin_country: { type: "string" },
        },
        required: ["departure_date", "origin_country"],
      },
    },
    {
      name: "submit_endorsement",
      description:
        "Terminal: submit the health certificate to the origin veterinary authority (MOCCAE / APHA / USDA-APHIS). Writes to endorsement_submissions.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: {
            type: "string",
            enum: ["MOCCAE", "APHA", "USDA_APHIS", "AQSIQ", "DAFF", "CFIA", "OTHER"],
          },
          document_id: {
            type: "string",
            description: "The vet-signed health certificate document being submitted.",
          },
          method: {
            type: "string",
            enum: ["online_portal", "courier", "in_person"],
          },
          tracking_number: {
            type: "string",
            description: "Courier tracking number; omit for online_portal or in_person.",
          },
          cited_rules: {
            type: "array",
            items: { type: "string" },
            description: "requirement_codes that establish this authority is the correct one.",
          },
        },
        required: ["case_id", "authority", "document_id", "method", "cited_rules"],
      },
    },
    {
      name: "propose_date",
      description:
        "Terminal: feed a candidate submission date back to the consensus-timeline round. Use when the departure date is not yet fixed and other agents need to converge first.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          submission_date: { type: "string" },
          rationale: { type: "string" },
        },
        required: ["case_id", "submission_date", "rationale"],
      },
    },
    {
      name: "request_document",
      description:
        "Terminal: block on the vet health certificate the owner has not uploaded yet. Routes to Comms.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          kind: { type: "string", enum: ["health_cert"] },
        },
        required: ["case_id", "kind"],
      },
    },
    {
      name: "ask_user_for_input",
      description:
        "Terminal: ask the owner for a fact we need (e.g. preferred courier, in-person availability).",
      input_schema: {
        type: "object",
        properties: {
          field: { type: "string" },
          question: { type: "string" },
        },
        required: ["field", "question"],
      },
    },
  ],
  terminal_tools: [
    "submit_endorsement",
    "propose_date",
    "request_document",
    "ask_user_for_input",
  ],
  budget: { max_turns: 6, max_input_tokens: 40_000 },
});
