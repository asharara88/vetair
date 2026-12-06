// Status Watchdog — portfolio-level sweep. Runs after an orchestrator cycle
// (and on manual trigger). Deterministic SQL filter finds STALE candidates,
// then Sonnet reasons about each one and chooses a terminal per case:
// dispatch_exception / notify_operator / mark_benign.
//
// Lives as the supabase/functions/status-watchdog-agent edge function; this
// static definition is the registry contract and the single source of truth
// for the UI roster.
//
// NOTE on terminals: the `agent_runs` row for the sweep itself is closed with
// the synthetic `sweep_complete` marker; the per-stale-case decision uses one
// of the three terminal tools listed below.

import { type AgentDefinition, validateAgent } from "./types";

export const STATUS_WATCHDOG: AgentDefinition = validateAgent({
  name: "status_watchdog",
  type: "watchdog",
  model: "claude-sonnet-4-6",
  user_facing_label: "Status Watchdog",
  description:
    "Portfolio sweep. Deterministic SQL pre-filter finds stale open cases; Sonnet decides per case whether the silence is a real problem (dispatch exception), worth a human glance (notify), or expected (benign).",
  prompt_path: "lib/prompts/status-watchdog.md",
  tools: [
    {
      name: "dispatch_exception",
      description:
        "Terminal: hand this case to the exception_handler with a concrete problem statement.",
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
        "Terminal: write a notification for a human to glance at — not actionable enough to auto-remediate.",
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
        "Terminal: the case is quiet but that is expected (far-off travel date, awaiting a known external wait). No action.",
      input_schema: {
        type: "object",
        properties: { reason: { type: "string" } },
        required: ["reason"],
      },
    },
  ],
  terminal_tools: ["dispatch_exception", "notify_operator", "mark_benign"],
  // Per-stale-case budget. Sweep-level cap on cases reasoned about lives in
  // the edge function (MAX_STALE_CASES_PER_SWEEP).
  budget: { max_turns: 1, max_input_tokens: 20_000 },
});
