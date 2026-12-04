// Shared tool schema fragments.
// Extracted out of the per-agent files so the request_document kind enum
// stays in one place as new document types are added, and so the three
// identical yield-the-loop tools don't drift across agents.

import type { AgentTool } from "./types";

// Document kinds grow in capability as the case moves through the pipeline:
// intake asks for the common four; compliance adds the regulatory artefacts;
// the synthesized specialist additionally allows a destination-confirmation
// request before engaging with country-scoped rules.
export const DOCUMENT_KINDS_BASIC = [
  "rabies",
  "microchip",
  "passport",
  "vet_records",
] as const;

export const DOCUMENT_KINDS_COMPLIANCE = [
  ...DOCUMENT_KINDS_BASIC,
  "import_permit",
  "endorsement",
] as const;

export const DOCUMENT_KINDS_SPECIALIST = [
  ...DOCUMENT_KINDS_COMPLIANCE,
  "confirm_destination",
] as const;

// Canonical "yield the loop" terminal. Different agents give it slightly
// different descriptions depending on their role; the shape is the same.
export function acknowledgeAndWaitTool(description: string): AgentTool {
  return {
    name: "acknowledge_and_wait",
    description,
    input_schema: {
      type: "object",
      properties: { reason: { type: "string" } },
      required: ["reason"],
    },
  };
}

// Canonical "pause for an owner reply" terminal, used by intake and compliance.
export function askUserForInputTool(description: string): AgentTool {
  return {
    name: "ask_user_for_input",
    description,
    input_schema: {
      type: "object",
      properties: {
        field: { type: "string" },
        question: { type: "string" },
      },
      required: ["field", "question"],
    },
  };
}
