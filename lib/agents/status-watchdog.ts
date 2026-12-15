// Status Watchdog — portfolio-level staleness sweep.
// Fires at the end of each orchestrator cycle (orchestrator posts to its edge
// function after its terminal). A deterministic SQL pre-filter picks STALE
// candidate cases cheaply; Sonnet then reasons per-case whether silence is
// a real problem or expected, and routes to exception_handler, the operator,
// or marks benign.
//
// Edge function: supabase/functions/status-watchdog-agent/index.ts

import { type AgentDefinition, validateAgent } from "./types";

export const STATUS_WATCHDOG: AgentDefinition = validateAgent({
  name: "status_watchdog",
  type: "status_watchdog",
  model: "claude-sonnet-4-6",
  user_facing_label: "Status Watchdog",
  description:
    "Portfolio-level sweep. Deterministic pre-filter flags stale non-terminal cases; LLM decides per case whether silence is a problem or expected, and routes to exception_handler or the operator.",
  prompt_path: "lib/prompts/status_watchdog.md",
  tools: [
    {
      name: "dispatch_exception",
      description:
        "Terminal: real, actionable problem. Hand off to exception_handler with a clear problem statement and severity.",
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
        "Terminal: worth a human glance but not an automated remediation. Writes a notification message.",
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
        "Terminal: quiet but expected (far-off travel date, awaiting a known external wait). No action taken.",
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
