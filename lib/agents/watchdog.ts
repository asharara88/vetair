// Watchdog — portfolio-wide staleness sweeper.
// Mirror of the live `status-watchdog-agent` edge function at
// supabase/functions/status-watchdog-agent/index.ts. The edge function holds
// the SQL pre-filter and the loop; this manifest is what agent_registry
// exposes so the UI roster can render the agent and the orchestrator can see
// it as a dispatch target when another agent asks for a sweep.

import { type AgentDefinition, validateAgent } from "./types";

export const WATCHDOG: AgentDefinition = validateAgent({
  name: "status_watchdog",
  type: "watchdog",
  model: "claude-sonnet-4-6",
  user_facing_label: "Status Watchdog",
  description:
    "Portfolio-wide staleness sweeper. Deterministic SQL pre-filter + Sonnet per-case triage; dispatches exception_handler or notifies on genuine urgency.",
  prompt_path: "lib/prompts/watchdog.md",
  tools: [
    {
      name: "dispatch_exception",
      description:
        "Terminal (per case): real, actionable problem needing remediation. Routes to exception_handler via agent_messages.",
      input_schema: {
        type: "object",
        properties: {
          problem: { type: "string" },
          severity: { type: "string", enum: ["critical", "high", "medium"] },
          suggested_action: { type: "string" },
        },
        required: ["problem", "severity"],
      },
    },
    {
      name: "notify_operator",
      description:
        "Terminal (per case): worth a human glance but not an automated exception. Writes an operator notification.",
      input_schema: {
        type: "object",
        properties: {
          note: { type: "string" },
          severity: { type: "string", enum: ["high", "medium", "low"] },
        },
        required: ["note"],
      },
    },
    {
      name: "mark_benign",
      description:
        "Terminal (per case): quiet but expected (far-off travel, awaiting a known external wait). No action taken.",
      input_schema: {
        type: "object",
        properties: { reason: { type: "string" } },
        required: ["reason"],
      },
    },
  ],
  terminal_tools: ["dispatch_exception", "notify_operator", "mark_benign"],
  budget: { max_turns: 1, max_input_tokens: 20_000 },
});
