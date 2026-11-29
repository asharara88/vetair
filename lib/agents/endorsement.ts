// Endorsement — coordinates the 10-day endorsement window with
// MOCCAE / APHA submission and courier tracking.

import { type AgentDefinition, validateAgent } from "./types";

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement Office",
  description:
    "Coordinates the 10-day endorsement window: schedules the origin-country government endorsement (MOCCAE / APHA / USDA APHIS / AQIS / CFIA), submits the health certificate, and tracks courier return of the stamped original.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_booking",
      description:
        "Read the confirmed flight booking so the endorsement window can be anchored to the departure date.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "read_vet_appointments",
      description:
        "Read the vet appointments on this case — in particular the signed health certificate exam date.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "schedule_endorsement",
      description:
        "Terminal: schedule the endorsement with the origin-country authority (the one that governs the vet who signed the certificate). The date must fall inside the 10-day pre-flight window.",
      input_schema: {
        type: "object",
        properties: {
          authority: {
            type: "string",
            enum: ["MOCCAE", "APHA", "USDA_APHIS", "AQIS", "CFIA", "DEFRA"],
          },
          appointment_date: { type: "string" },
          courier_tracking_hint: { type: "string" },
        },
        required: ["authority", "appointment_date"],
      },
    },
    {
      name: "endorsement_not_feasible",
      description:
        "Terminal: the 10-day window does not contain a viable slot given the current flight date. Escalates to the exception handler.",
      input_schema: {
        type: "object",
        properties: {
          reason: { type: "string" },
          suggested_flight_date: { type: "string" },
        },
        required: ["reason"],
      },
    },
  ],
  terminal_tools: ["schedule_endorsement", "endorsement_not_feasible"],
  budget: { max_turns: 4, max_input_tokens: 30_000 },
});
