// Status Watchdog — portfolio-level staleness sweep fired at the end of each
// orchestrator cycle. A deterministic SQL pre-filter flags stale cases (threshold
// tightens as target_date approaches); Sonnet then reasons case-by-case about
// whether that silence is a real problem or expected quiet. One terminal per
// stale case: dispatch_exception, notify_operator, or mark_benign.
//
// Runtime: supabase/functions/status-watchdog-agent/index.ts. This definition
// keeps the agent first-class in the TS registry (Architecture page, orchestrator
// routing, AgentRegistry panel).

import { type AgentDefinition, validateAgent } from "./types";

export const STATUS_WATCHDOG: AgentDefinition = validateAgent({
  name: "status_watchdog",
  type: "status_watchdog",
  model: "claude-sonnet-4-6",
  user_facing_label: "Status Watchdog",
  description:
    "Portfolio-level staleness sweep. Deterministic SQL flags stale cases; Sonnet reasons per case about real urgency vs expected quiet. Routes to exception_handler, an operator notification, or no-op.",
  prompt_path: "lib/prompts/status_watchdog.md",
  tools: [
    {
      name: "dispatch_exception",
      description:
        "Terminal: this case has a real, actionable problem. Hand it to exception_handler with a clear problem statement.",
      input_schema: {
        type: "object",
        properties: {
          problem: { type: "string", description: "What is wrong, concretely." },
          severity: { type: "string", enum: ["critical", "high", "medium"] },
          suggested_action: { type: "string" },
        },
        required: ["problem", "severity"],
      },
    },
    {
      name: "notify_operator",
      description:
        "Terminal: worth a human's attention but not an automated exception. Writes an agent_messages notification.",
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
        "Terminal: the case is quiet but that is expected (e.g. far-off travel date, awaiting a known external wait). No action.",
      input_schema: {
        type: "object",
        properties: { reason: { type: "string" } },
        required: ["reason"],
      },
    },
  ],
  terminal_tools: ["dispatch_exception", "notify_operator", "mark_benign"],
  budget: { max_turns: 2, max_input_tokens: 20_000 },
});
