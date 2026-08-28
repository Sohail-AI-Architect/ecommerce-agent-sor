/**
 * Dispute Sub-Agent — high-value disputes & merchant escalation.
 *
 * Specialized sub-agent for cases where policy demands a human: ESC-300
 * high-value orders and merchant-side dispute handling. Contract:
 *  - NEVER processes refunds itself; it prepares materials for review.
 *  - Drafts a merchant-facing response via `draft_dispute_response` using
 *    the deterministic checker's reasoning (never its own judgment).
 *  - Always leaves the session gated on human approval so the harness
 *    HITL gate engages.
 */

import type { AgentState, AuditCheckResult, Dispute, Order } from "@/types/agent";
import type { TurnContext } from "@/lib/agent/auditLog";
import { draftDisputeResponse } from "@/lib/agent/tools/stripeTools";
import { checkPolicy } from "@/lib/agent/checkers/policyChecker";
import type { SubAgentResult } from "@/lib/agent/subagents/types";

export interface DisputeSubAgentInput {
  /** Existing dispute + audit result handed off by the refund sub-agent. */
  dispute?: Dispute;
  audit?: AuditCheckResult;
}

/**
 * Handle a high-value / escalated dispute. Runs the deterministic audit if
 * the caller did not already provide one, drafts a response for merchant
 * review, and escalates to Human-in-the-Loop approval.
 */
export async function runDisputeSubAgent(
  state: AgentState,
  order: Order,
  input: DisputeSubAgentInput = {}
): Promise<SubAgentResult> {
  const dispute: Dispute =
    input.dispute ??
    {
      id: `DSP-${order.id}`,
      orderId: order.id,
      reason: "other",
      status: "under_review",
      userEvidence: "",
      riskScore: 0,
    };

  // Trusting the checker: reuse the caller's audit or compute it deterministically.
  const audit = input.audit ?? (await checkPolicy(dispute, order));
  const context: TurnContext = { orderId: order.id, amount: order.amount, disputeId: dispute.id };

  // Tool call: draft_dispute_response — safe (no side effects), autonomous use allowed.
  const draft = await draftDisputeResponse({
    disputeId: dispute.id,
    orderId: order.id,
    policyReasoning: audit.reasoning,
  });

  return {
    state: {
      ...state,
      currentStep: "awaiting_approval",
      humanApprovalRequired: true,
    },
    reply:
      `Order ${order.id} ($${order.amount.toFixed(2)}) appears eligible, but its value exceeds ` +
      `our $300.00 threshold, so it has been escalated to a human specialist for approval. ` +
      `A dispute response has been drafted (${draft.disputeId}) and is awaiting review — ` +
      `you'll hear back shortly.`,
    audit,
    outcome: "hitl_escalated",
    context,
  };
}
