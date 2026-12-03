// Shared tool definitions reused across multiple agents.
// Keep this list intentionally small: only tools whose *shape and intent*
// are identical across the agents that expose them belong here. Tools
// whose description/semantics shift per agent (e.g. request_document,
// ask_user_for_input) stay inline so each agent can justify its wording.

import type { AgentTool } from "./types";

/**
 * Terminal yield. Call when no outbound action is appropriate and the
 * agent should hand control back to the Orchestrator without a message
 * or state change.
 */
export const ACKNOWLEDGE_AND_WAIT_TOOL: AgentTool = {
  name: "acknowledge_and_wait",
  description:
    "Terminal: yield the loop without dispatch or outbound message. Use when no action is appropriate right now.",
  input_schema: {
    type: "object",
    properties: { reason: { type: "string" } },
    required: ["reason"],
  },
};

/**
 * Standard document-kind enum used by compliance-family agents.
 * Intake uses a narrower enum because it never asks for permits or
 * endorsements; specialist adds `confirm_destination`. Keep this list
 * in sync with the `documents.document_type` CHECK constraint.
 */
export const COMPLIANCE_DOCUMENT_KINDS = [
  "rabies",
  "microchip",
  "passport",
  "vet_records",
  "import_permit",
  "endorsement",
] as const;

export type ComplianceDocumentKind = (typeof COMPLIANCE_DOCUMENT_KINDS)[number];
