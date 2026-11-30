// Shared tool definitions — single source of truth for schemas reused
// across multiple agents. Each agent still owns its own tool array; this
// file just exists to keep the enum lists and common schemas from drifting.

import type { AgentTool } from "./types";

// Document kinds the owner can be asked to upload. Order matters for
// prompt stability: appending new values is safe, reordering is not.
export const DOCUMENT_KIND_INTAKE = [
  "rabies",
  "microchip",
  "passport",
  "vet_records",
] as const;

export const DOCUMENT_KIND_COMPLIANCE = [
  ...DOCUMENT_KIND_INTAKE,
  "import_permit",
  "endorsement",
] as const;

export const DOCUMENT_KIND_SPECIALIST = [
  ...DOCUMENT_KIND_COMPLIANCE,
  "confirm_destination",
] as const;

// Owner-facing comms channels.
export const COMMS_CHANNELS = ["whatsapp", "email", "sms"] as const;
export const COMMS_CHANNELS_DOC_REQUEST = ["whatsapp", "email"] as const;

// ask_user_for_input shares one schema; the description is per-agent,
// so each agent constructs its own tool using this factory.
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

// acknowledge_and_wait is identical across agents, including description.
export const ACKNOWLEDGE_AND_WAIT_TOOL: AgentTool = {
  name: "acknowledge_and_wait",
  description:
    "Terminal: yield the loop without dispatch. Use when the case is in a state that needs another agent or an inbound event before the next action.",
  input_schema: {
    type: "object",
    properties: { reason: { type: "string" } },
    required: ["reason"],
  },
};
