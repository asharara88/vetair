// Shared types for the MAS agent definitions.
// One AgentDefinition per file under lib/agents/<name>.ts. The registry
// in lib/agents/index.ts aggregates them so the orchestrator, edge
// functions, and the Next.js API can resolve "what does this agent do".

import type { AgentType } from "./registry-meta";

// Anthropic tool manifest entry — kept loose to avoid pinning to a specific
// SDK version. The shape matches the messages API tool definition.
export interface AgentTool {
  name: string;
  description: string;
  input_schema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

// Model handles match Anthropic's published model ids exactly.
// We pin the *family*; the dispatcher resolves the active alias at call time.
export type ModelId =
  | "claude-opus-4-7"
  | "claude-sonnet-4-6"
  | "claude-haiku-4-5";

export interface AgentBudget {
  max_turns: number;
  max_input_tokens: number;
  max_dissent_rounds?: number;
}

export interface AgentDefinition {
  /** Stable handle used in agent_registry.agent_name and agent_runs.agent_name. */
  name: string;
  /** Coarse role category — drives UI tone + dispatch routing. */
  type: AgentType;
  /** Default model. Synthesized specialists may override at runtime. */
  model: ModelId;
  /** Pretty label shown in the UI (Architecture page, AgentRegistry panel). */
  user_facing_label: string;
  /** Short description for the registry / debug surfaces. */
  description: string;
  /** Path (relative to repo root) of the markdown prompt. */
  prompt_path: string;
  /** Tools the loop may call. */
  tools: AgentTool[];
  /** Subset of tool names that *end* the loop when invoked. */
  terminal_tools: string[];
  /** Hard budget; orchestrator escalates to human on exhaustion. */
  budget: AgentBudget;
}

// Convenience: assert at module load that the tool manifest is well-formed:
//   - tool names are unique
//   - terminal_tools are unique and a subset of tools[]
// Runs at import time via the validateAgent wrapper on each AgentDefinition.
export function validateAgent(def: AgentDefinition): AgentDefinition {
  const toolNames = def.tools.map((t) => t.name);
  const dupTools = toolNames.filter((n, i) => toolNames.indexOf(n) !== i);
  if (dupTools.length > 0) {
    throw new Error(`Agent "${def.name}" has duplicate tool names: ${[...new Set(dupTools)].join(", ")}`);
  }
  const dupTerminals = def.terminal_tools.filter((n, i) => def.terminal_tools.indexOf(n) !== i);
  if (dupTerminals.length > 0) {
    throw new Error(`Agent "${def.name}" has duplicate terminal_tools: ${[...new Set(dupTerminals)].join(", ")}`);
  }
  const known = new Set(toolNames);
  const missing = def.terminal_tools.filter((t) => !known.has(t));
  if (missing.length > 0) {
    throw new Error(`Agent "${def.name}" lists terminal tools not present in tools[]: ${missing.join(", ")}`);
  }
  return def;
}
