// Tool schemas shared across agent definitions.
// Keeping them here means a single source of truth for cross-agent vocab
// (document kinds, yield semantics, human-handoff shape) — adding a new
// document kind touches one file, not four.

import type { AgentTool } from "./types";

// Document types the owner can be asked to supply. The literal union is
// re-exported so TS callers can narrow at compile time.
export const DOCUMENT_KINDS = [
  "rabies",
  "microchip",
  "passport",
  "vet_records",
  "import_permit",
  "endorsement",
  "confirm_destination",
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

// Default enum used by Intake and Comms. Compliance + Specialist widen this
// to include permit/endorsement requests by passing a custom subset.
export const INTAKE_DOCUMENT_KINDS: readonly DocumentKind[] = [
  "rabies",
  "microchip",
  "passport",
  "vet_records",
];

export const COMPLIANCE_DOCUMENT_KINDS: readonly DocumentKind[] = [
  "rabies",
  "microchip",
  "passport",
  "vet_records",
  "import_permit",
  "endorsement",
];

export const SPECIALIST_DOCUMENT_KINDS: readonly DocumentKind[] = [
  ...COMPLIANCE_DOCUMENT_KINDS,
  "confirm_destination",
];

/** Terminal: ask the owner (via Comms) for a specific document type. */
export function requestDocumentTool(
  kinds: readonly DocumentKind[],
  opts: { withCaseId?: boolean; withChannel?: boolean } = {},
): AgentTool {
  const properties: Record<string, unknown> = {
    kind: { type: "string", enum: [...kinds] },
  };
  const required: string[] = ["kind"];
  if (opts.withCaseId) {
    properties.case_id = { type: "string" };
    required.unshift("case_id");
  }
  if (opts.withChannel) {
    properties.channel = { type: "string", enum: ["whatsapp", "email"] };
    required.splice(required.length, 0, "channel");
  }
  return {
    name: "request_document",
    description: "Terminal: ask the owner via Comms for a missing document.",
    input_schema: { type: "object", properties, required },
  };
}

/** Terminal: yield the loop without dispatching further work. */
export const ACKNOWLEDGE_AND_WAIT_TOOL: AgentTool = {
  name: "acknowledge_and_wait",
  description: "Terminal: yield the loop without dispatch (e.g. waiting on owner reply).",
  input_schema: {
    type: "object",
    properties: { reason: { type: "string" } },
    required: ["reason"],
  },
};

/** Terminal: ask the owner a single-question prompt and yield until they reply. */
export const ASK_USER_FOR_INPUT_TOOL: AgentTool = {
  name: "ask_user_for_input",
  description: "Terminal: send a single-question prompt and yield until the owner replies.",
  input_schema: {
    type: "object",
    properties: {
      field: { type: "string" },
      question: { type: "string" },
    },
    required: ["field", "question"],
  },
};
