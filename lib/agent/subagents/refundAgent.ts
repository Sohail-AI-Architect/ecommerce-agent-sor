/**
 * Refund Sub-Agent — refund policy validation & processing.
 *
 * Specialized sub-agent for refund/return intents. Contract:
 *  1. Always audit the dispute with the deterministic checker (`checkPolicy`)
 *     before any money moves — "Trusting the Checker".
 *  2. Ineligible (RET-30D / DIG-NR violations) → refuse and cite the rules.
 *  3. `requiresHumanApproval` (ESC-300) → delegate to the Dispute Sub-Agent.
 *  4. Eligible & below the escalation threshold → process refund via Stripe.
 */

import type { AgentState, Dispute, DisputeReason, Order } from "@/types/agent";
import type { TurnContext } from "@/lib/agent/auditLog";
import { processRefund } from "@/lib/agent/tools/stripeTools";
import { checkPolicy } from "@/lib/agent/checkers/policyChecker";
import { runDisputeSubAgent } from "@/lib/agent/subagents/disputeAgent";
import type { SubAgentResult } from "@/lib/agent/subagents/types";

const REASON_PATTERNS: Array<[DisputeReason, RegExp]> = [
  ["damaged_item", /\b(damaged|broken|cracked|defective)\b/i],
  ["not_received", /\b(never arrived|not received|missing package)\b/i],
  ["wrong_item", /\b(wrong item|incorrect item|sent me the wrong)\b/i],
  ["not_as_described", /\b(not as described|doesn't match|does not match)\b/i],
  ["duplicate_charge", /\b(duplicate charge|charged twice|double charge)\b/i],
];

function inferDisputeReason(message: string): DisputeReason {
  for (const [reason, pattern] of REASON_PATTERNS) {
    if (pattern.test(message)) return reason;
  }
  return "other";
}

/**
 * Handle a refund/return request against a known order.
 * Deterministic policy audit gates every outcome.
 */
export async function runRefundSubAgent(
  state: AgentState,
  order: Order,
  userMessage: string
): Promise<SubAgentResult> {
  const dispute: Dispute = {
    id: `DSP-${order.id}`,
    orderId: order.id,
    reason: inferDisputeReason(userMessage),
    status: "under_review",
    userEvidence: userMessage,
    riskScore: 0,
  };

  // Deterministic verifier — this sub-agent trusts this result.
  const audit = await checkPolicy(dispute, order);
  const context: TurnContext = { orderId: order.id, amount: order.amount, disputeId: dispute.id };

  // Rule violated (e.g. RET-30D, DIG-NR): refuse and cite the checker.
  if (!audit.isEligible) {
    return {
      state: { ...state, currentStep: "closed" },
      reply:
        `I'm sorry, but order ${order.id} is not eligible for a refund. ` +
        audit.ruleViolations.map((v) => v.description).join(" "),
      audit,
      outcome: "policy_violation",
      context,
    };
  }

  // Escalation rule triggered (e.g. ESC-300): hand off to the dispute agent.
  if (audit.requiresHumanApproval) {
    return runDisputeSubAgent(state, order, { dispute, audit });
  }

  // Eligible and below escalation threshold → process refund via Stripe tool.
  const refund = await processRefund({
    disputeId: dispute.id,
    orderId: order.id,
    amount: order.amount,
    approvedByHuman: true, // policy pre-approved; no HITL gate required
  });

  if (refund.status !== "succeeded") {
    return {
      state: { ...state, currentStep: "awaiting_approval", humanApprovalRequired: true },
      reply: `Your refund for ${order.id} could not be processed automatically and was escalated.`,
      audit,
      outcome: "hitl_escalated",
      context,
    };
  }

  return {
    state: { ...state, currentStep: "closed" },
    reply:
      `Good news! Your refund of $${order.amount.toFixed(2)} for order ${order.id} has been ` +
      `approved and processed (${refund.refundId}). Please allow 3–5 business days ` +
      `for it to appear on your statement.`,
    audit,
    outcome: "refund_processed",
    context,
  };
}
