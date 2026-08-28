/**
 * Shared contract for all Sub-Agents.
 *
 * Every sub-agent returns a `SubAgentResult` so the support loop can route
 * uniformly and the harness can audit/record every turn. Kept in its own
 * module to avoid circular imports between the loop and its sub-agents.
 */

import type { AgentState, AuditCheckResult } from "@/types/agent";
import type { TurnContext, TurnOutcome } from "@/lib/agent/auditLog";

export interface SubAgentResult {
  state: AgentState;
  /** Customer-facing response string. */
  reply: string;
  /** Present when a policy/dispute audit ran during this turn. */
  audit?: AuditCheckResult;
  /** Governance classification of the turn (for the audit log). */
  outcome: TurnOutcome;
  /** Order/dispute context extracted during the turn. */
  context: TurnContext;
}
