// Endorsement — owns the pre-flight endorsement timeline. Enforces the 10-day
// window, submits to MOCCAE / APHA / equivalent authority, and tracks the
// courier until the endorsed certificate is back in hand.

import { type AgentDefinition, validateAgent } from "./types";

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement Desk",
  description:
    "Owns the pre-flight endorsement timeline (MOCCAE/APHA). Submits within the 10-day window and tracks the courier.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_endorsement_window",
      description:
        "Compute the endorsement window from target_date and corridor rules. Returns { opens_on, closes_on, authority }.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_health_certificate",
      description:
        "Read the uploaded health certificate document record (issued by the OV inside the window).",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "submit_endorsement",
      description:
        "Terminal: submit the health certificate to the endorsing authority. `submission_ref` is the authority's tracking number if available.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: {
            type: "string",
            enum: ["MOCCAE", "APHA", "USDA", "AVA", "DAFF", "MPI", "other"],
          },
          submitted_on: { type: "string", description: "YYYY-MM-DD" },
          submission_ref: { type: "string" },
          courier: { type: "string" },
          tracking_number: { type: "string" },
          cited_rules: { type: "array", items: { type: "string" } },
        },
        required: ["case_id", "authority", "submitted_on", "cited_rules"],
      },
    },
    {
      name: "window_not_open",
      description:
        "Terminal: endorsement window has not opened yet. Returns the `opens_on` date so the orchestrator can schedule a retry.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          opens_on: { type: "string", description: "YYYY-MM-DD" },
        },
        required: ["case_id", "opens_on"],
      },
    },
    {
      name: "missing_prerequisite",
      description:
        "Terminal: cannot submit — a required document or appointment is not yet in hand.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          missing: {
            type: "string",
            enum: ["health_certificate", "vet_appointment", "import_permit", "titer_result"],
          },
          cited_rule: { type: "string" },
        },
        required: ["case_id", "missing", "cited_rule"],
      },
    },
  ],
  terminal_tools: ["submit_endorsement", "window_not_open", "missing_prerequisite"],
  budget: { max_turns: 5, max_input_tokens: 40_000 },
});
