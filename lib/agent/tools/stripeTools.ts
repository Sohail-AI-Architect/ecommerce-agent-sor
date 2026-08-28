/**
 * Stripe Tools — tool definitions exposed to the agent for dispute
 * drafting and refund processing. These are *irreversible* actions, so
 * implementations must only run after the deterministic policy checker
 * approves AND human approval is granted when required.
 */

export interface DraftDisputeResponseInput {
  disputeId: string;
  orderId: string;
  /** The audit result reasoning to include in the drafted response. */
  policyReasoning: string;
}

export interface ProcessRefundInput {
  disputeId: string;
  orderId: string;
  amount: number;
  /** Confirmation that required approvals have been obtained. */
  approvedByHuman: boolean;
}

export interface DisputeDraft {
  disputeId: string;
  draftText: string;
}

/**
 * Tool: draft a dispute response for review. Safe (read-only side effects),
 * so it may be called autonomously by the agent loop.
 */
export async function draftDisputeResponse(
  input: DraftDisputeResponseInput
): Promise<DisputeDraft> {
  // TODO: replace with real Stripe dispute update / response submission.
  return {
    disputeId: input.disputeId,
    draftText:
      `We reviewed order ${input.orderId} against store policy. ` +
      `Outcome: ${input.policyReasoning}`,
  };
}

/**
 * Tool: process a refund via Stripe. Irreversible — refuses to run
 * without explicit human approval recorded in the input.
 */
export async function processRefund(
  input: ProcessRefundInput
): Promise<{ refundId: string; status: "succeeded" | "blocked" }> {
  if (!input.approvedByHuman) {
    // Trusting the checker: never execute irreversible actions ungated.
    return { refundId: "", status: "blocked" };
  }

  // TODO: replace with a real Stripe refund API call.
  return { refundId: `re_${input.disputeId}`, status: "succeeded" };
}

/** Registry of Stripe tools available to the agent loop. */
export const stripeTools = [
  {
    name: "draft_dispute_response",
    description:
      "Draft a dispute response text based on the policy audit result for human review.",
    execute: draftDisputeResponse,
  },
  {
    name: "process_refund",
    description:
      "Process a refund for an approved dispute. Requires explicit human approval.",
    execute: processRefund,
  },
] as const;
