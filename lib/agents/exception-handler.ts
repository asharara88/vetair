// Exception Handler — fired by status_watchdog or any agent that trips an
// exception. Reads the case state, then computes the least-disruptive
// remediation and routes it: a concrete plan + operator notification, a
// corridor reroute, a re-enqueue to the orchestrator, or escalation.
//
// Lives as the supabase/functions/exception-handler-agent edge function;
// this static definition is the registry contract.

import { type AgentDefinition, validateAgent } from "./types";

export const EXCEPTION_HANDLER: AgentDefinition = validateAgent({
  name: "exception_handler",
  type: "exception_handler",
  model: "claude-sonnet-4-6",
  user_facing_label: "Exception Handler",
  description:
    "Computes a remediation path for a flagged case. Prefers the least-disruptive fix: re-enqueue if just info arrived, plan + notify operator for concierge actions, reroute for cargo blockages, escalate when liability or welfare is at stake.",
  prompt_path: "lib/prompts/exception-handler.md",
  tools: [
    {
      name: "read_case_state",
      description:
        "Read the full case state (owner, pet, latest assessment + audit, recent runs + messages) before deciding. Call first.",
      input_schema: { type: "object", properties: {} },
    },
    {
      name: "emit_remediation_plan",
      description:
        "Terminal: a concrete fix exists. Records the plan and notifies the human operator.",
      input_schema: {
        type: "object",
        properties: {
          plan: { type: "string" },
          steps: { type: "array", items: { type: "string" } },
          requires_customer_action: { type: "boolean" },
        },
        required: ["plan", "steps"],
      },
    },
    {
      name: "reroute_corridor",
      description:
        "Terminal: route or cargo blockage (embargo, cancelled flight, no cargo space). Propose an alternate routing.",
      input_schema: {
        type: "object",
        properties: {
          reason: { type: "string" },
          proposed_route: { type: "string" },
        },
        required: ["reason", "proposed_route"],
      },
    },
    {
      name: "request_orchestrator_cycle",
      description:
        "Terminal: case just needs the orchestrator to re-evaluate (new info arrived). Re-enqueue it.",
      input_schema: {
        type: "object",
        properties: { reason: { type: "string" } },
        required: ["reason"],
      },
    },
    {
      name: "escalate_to_human",
      description:
        "Terminal: no safe automated path — money, legal liability, or animal welfare is at stake.",
      input_schema: {
        type: "object",
        properties: {
          reason: { type: "string" },
          blocking_issue: { type: "string" },
        },
        required: ["reason", "blocking_issue"],
      },
    },
    {
      name: "fail_exception",
      description:
        "Terminal: could not compute a remediation. Logs and escalates with the stop reason.",
      input_schema: {
        type: "object",
        properties: { reason: { type: "string" } },
        required: ["reason"],
      },
    },
  ],
  terminal_tools: [
    "emit_remediation_plan",
    "reroute_corridor",
    "request_orchestrator_cycle",
    "escalate_to_human",
    "fail_exception",
  ],
  budget: { max_turns: 4, max_input_tokens: 40_000 },
});
