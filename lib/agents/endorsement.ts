// Endorsement — issues the regulatory paperwork.
// Opens the 10-day endorsement window, files with MOCCAE (UAE) / APHIS (US) /
// equivalent, and tracks courier delivery to the airline cut-off. Runs after
// vet appointments and flight booking are locked.

import { type AgentDefinition, validateAgent } from "./types";

export const ENDORSEMENT: AgentDefinition = validateAgent({
  name: "endorsement",
  type: "endorsement",
  model: "claude-sonnet-4-6",
  user_facing_label: "Endorsement Desk",
  description:
    "Issues the regulatory paperwork. Opens the 10-day endorsement window, files with MOCCAE / APHIS, tracks the courier to the airline cut-off.",
  prompt_path: "lib/prompts/endorsement.md",
  tools: [
    {
      name: "read_case_bundle",
      description:
        "Read case + pet + owner + the latest assessment + booked flight date. Needed to compute the endorsement window.",
      input_schema: {
        type: "object",
        properties: { case_id: { type: "string" } },
        required: ["case_id"],
      },
    },
    {
      name: "compute_window",
      description:
        "Compute the legal endorsement window from the flight date for the destination's authority. Returns {open, close, cut_off_at_airline}.",
      input_schema: {
        type: "object",
        properties: {
          authority: { type: "string", enum: ["moccae", "aphis", "defra", "other"] },
          flight_date: { type: "string", description: "ISO YYYY-MM-DD" },
          origin_country: { type: "string" },
        },
        required: ["authority", "flight_date", "origin_country"],
      },
    },
    {
      name: "submit_endorsement",
      description:
        "Non-terminal: file the endorsement package with the chosen authority. Returns a submission_ref and the authority's expected response time.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: { type: "string", enum: ["moccae", "aphis", "defra", "other"] },
          package_document_ids: {
            type: "array",
            items: { type: "string" },
            description: "document rows that make up the package (vet certs, import permit, etc.)",
          },
        },
        required: ["case_id", "authority", "package_document_ids"],
      },
    },
    {
      name: "book_courier",
      description:
        "Non-terminal: book a courier to move the endorsed package from authority to airline check-in before cut-off.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          pickup_at: { type: "string" },
          dropoff_airport: { type: "string" },
          not_later_than: { type: "string" },
        },
        required: ["case_id", "pickup_at", "dropoff_airport", "not_later_than"],
      },
    },
    {
      name: "emit_plan",
      description:
        "Terminal: emit the full endorsement + courier plan. Must cite the requirement_code for the endorsement rule and include the computed window.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          authority: { type: "string" },
          window_open: { type: "string" },
          window_close: { type: "string" },
          submission_ref: { type: "string" },
          courier_booking_ref: { type: "string" },
          requirement_code: { type: "string" },
          summary: { type: "string" },
        },
        required: [
          "case_id",
          "authority",
          "window_open",
          "window_close",
          "requirement_code",
          "summary",
        ],
      },
    },
    {
      name: "fail_window_missed",
      description:
        "Terminal: the flight date puts the endorsement window outside the authority's response SLA. Escalate — the flight needs rebooking.",
      input_schema: {
        type: "object",
        properties: {
          case_id: { type: "string" },
          reason: { type: "string" },
          earliest_feasible_flight_date: { type: "string" },
        },
        required: ["case_id", "reason", "earliest_feasible_flight_date"],
      },
    },
  ],
  terminal_tools: ["emit_plan", "fail_window_missed"],
  budget: { max_turns: 5, max_input_tokens: 40_000 },
});
