// Shared tool fragments. Kept intentionally small — each agent still declares
// its own tools[] so the registry remains the single place to see what an agent
// can do. These constants only exist to prevent drift where the exact same
// enum or schema is duplicated verbatim across files.

import type { AgentTool } from "./types";

// Canonical pet-relocation document kinds. The full set lives here; individual
// agents narrow it (e.g. Intake only knows the first four).
export const DOCUMENT_KINDS = [
  "rabies",
  "microchip",
  "passport",
  "vet_records",
  "import_permit",
  "endorsement",
] as const;

export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

// Yield-without-dispatch terminal. Used by Orchestrator and Comms.
export const ACK_AND_WAIT_TOOL: AgentTool = {
  name: "acknowledge_and_wait",
  description:
    "Terminal: yield the loop without dispatch (e.g. waiting on owner reply or on a scheduled external event).",
  input_schema: {
    type: "object",
    properties: { reason: { type: "string" } },
    required: ["reason"],
  },
};
