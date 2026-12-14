// Shared tool definitions reused across multiple agents.
// Keep this file terse — only add things that are literal duplicates
// in two or more AgentDefinition files.

import type { AgentTool } from "./types";

// Canonical document kinds the system understands. Each tier is a superset
// of the one before it; choose the narrowest list an agent can legitimately
// request so the model cannot ask for a document that would never satisfy it.
export const DOCUMENT_KIND_BASE = [
  "rabies",
  "microchip",
  "passport",
  "vet_records",
] as const;

export const DOCUMENT_KIND_COMPLIANCE = [
  ...DOCUMENT_KIND_BASE,
  "import_permit",
  "endorsement",
] as const;

export const DOCUMENT_KIND_SPECIALIST = [
  ...DOCUMENT_KIND_COMPLIANCE,
  "confirm_destination",
] as const;

export type DocumentKind = (typeof DOCUMENT_KIND_SPECIALIST)[number];

/**
 * Build a `request_document` tool with a scoped enum of document kinds.
 * Used by agents that drive the owner-facing request but do not themselves
 * dispatch the comms channel (intake, compliance, specialist).
 */
export function requestDocumentTool(kinds: readonly string[]): AgentTool {
  return {
    name: "request_document",
    description: "Terminal: ask the owner via Comms for a missing document.",
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: [...kinds] },
      },
      required: ["kind"],
    },
  };
}

/** Terminal: single-question prompt that yields until the owner replies. */
export const ASK_USER_INPUT_TOOL: AgentTool = {
  name: "ask_user_for_input",
  description:
    "Terminal: ask the owner via Comms for a missing fact (e.g. microchip date).",
  input_schema: {
    type: "object",
    properties: {
      field: { type: "string" },
      question: { type: "string" },
    },
    required: ["field", "question"],
  },
};

/** Terminal: yield the loop without further dispatch. */
export const ACKNOWLEDGE_AND_WAIT_TOOL: AgentTool = {
  name: "acknowledge_and_wait",
  description:
    "Terminal: yield the loop without dispatch (e.g. waiting on owner reply).",
  input_schema: {
    type: "object",
    properties: { reason: { type: "string" } },
    required: ["reason"],
  },
};
