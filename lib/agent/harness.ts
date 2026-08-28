/**
 * Agent Execution Harness.
 *
 * Owns the lifecycle of an agent session: initializes/retrieves AgentState,
 * feeds it through the reasoning loop (lib/agent/loops), enforces the
 * human-in-the-loop gate before any irreversible action, and persists
 * decision history for the audit trail.
 */

import type { AgentState } from "@/types/agent";
import { runSupportLoop, type SupportLoopResult } from "@/lib/agent/loops/supportLoop";

/** In-memory session store. TODO: swap for a durable store (Redis/DB). */
const SESSIONS = new Map<string, AgentState>();

/** Create a fresh agent state and register it in the session store. */
export async function initializeSession(sessionId: string): Promise<AgentState> {
  const state: AgentState = {
    sessionId,
    currentStep: "greeting",
    decisionHistory: [],
    humanApprovalRequired: false,
  };
  SESSIONS.set(sessionId, state);
  return state;
}

/**
 * Retrieve an existing session by ID or create a new one.
 * Passing no sessionId generates a fresh one.
 */
export async function getOrCreateSession(sessionId?: string): Promise<AgentState> {
  if (sessionId && SESSIONS.has(sessionId)) {
    return SESSIONS.get(sessionId)!;
  }
  return initializeSession(sessionId ?? crypto.randomUUID());
}

/**
 * Drive the agent forward one turn. Delegates reasoning/tool execution to
 * `runSupportLoop`, records every decision, and applies the human-approval
 * gate when policy demands it.
 */
export async function executeTurn(
  state: AgentState,
  userMessage: string
): Promise<SupportLoopResult> {
  const result = await runSupportLoop(state, userMessage);

  let finalState = result.state;
  if (finalState.humanApprovalRequired) {
    // Trusting the checker: route through the harness gate, never inline.
    finalState = requireHumanApproval(finalState);
  }

  finalState.decisionHistory.push({
    step: finalState.currentStep,
    timestamp: new Date().toISOString(),
    summary: result.audit
      ? `User message processed (policy audit: ${result.audit.isEligible ? "eligible" : "ineligible"}): "${userMessage.slice(0, 120)}"`
      : `User message processed: "${userMessage.slice(0, 120)}"`,
  });

  SESSIONS.set(finalState.sessionId, finalState);

  return { ...result, state: finalState };
}

/** Explicitly mark a session as requiring human approval. */
export function requireHumanApproval(state: AgentState): AgentState {
  // TODO: notify a human reviewer channel and pause execution.
  const gated: AgentState = {
    ...state,
    humanApprovalRequired: true,
    currentStep: "awaiting_approval",
  };
  SESSIONS.set(gated.sessionId, gated);
  return gated;
}
