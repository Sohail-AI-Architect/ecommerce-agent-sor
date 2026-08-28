/**
 * System of Record (SOR) — Policies layer.
 *
 * Deterministic e-commerce return & chargeback policy rules for
 * international client-grade testing. Rules are pure functions over
 * (Dispute, Order) — same inputs always produce the same output. The LLM
 * agent never invents policy; it only applies checker results.
 */

import type { Dispute, Order, PolicyViolation } from "@/types/agent";

/** Eligibility rules decide refund eligibility; escalation rules gate on humans. */
export type RuleKind = "eligibility" | "escalation";

export interface PolicyRule {
  id: string;
  description: string;
  kind: RuleKind;
  /** Returns a violation if the rule is broken/triggered, otherwise null. */
  evaluate: (dispute: Dispute, order: Order) => PolicyViolation | null;
}

/** Store return & chargeback policy rules. */
export const POLICY_RULES: PolicyRule[] = [
  {
    id: "RET-30D",
    kind: "eligibility",
    description:
      "Return must be requested within 30 days of delivery (or purchase, if not yet delivered).",
    evaluate: (dispute, order) => {
      const anchorDate = order.deliveredAt ?? order.purchaseDate;
      const ageDays = Math.floor((Date.now() - new Date(anchorDate).getTime()) / 86_400_000);
      if (ageDays > order.returnWindowDays) {
        return {
          ruleId: "RET-30D",
          description: `Order reference date is ${ageDays} days old, exceeding the ${order.returnWindowDays}-day return window.`,
        };
      }
      return null;
    },
  },
  {
    id: "ESC-300",
    kind: "escalation",
    description:
      "Orders of $300.00 or more require Human-in-the-Loop approval before any refund.",
    evaluate: (dispute, order) => {
      if (order.amount >= 300.0) {
        return {
          ruleId: "ESC-300",
          description: `Order amount $${order.amount.toFixed(2)} meets or exceeds the $300.00 high-value threshold; human approval required.`,
        };
      }
      return null;
    },
  },
  {
    id: "DIG-NR",
    kind: "eligibility",
    description: "Digital items are non-refundable once delivered.",
    evaluate: (dispute, order) => {
      const digitalItems = order.items.filter((item) => item.isDigital === true);
      if (
        digitalItems.length > 0 &&
        ["damaged_item", "not_as_described", "other"].includes(dispute.reason)
      ) {
        const skus = digitalItems.map((item) => item.sku).join(", ");
        return {
          ruleId: "DIG-NR",
          description: `Digital items (${skus}) are non-refundable and cannot be returned.`,
        };
      }
      return null;
    },
  },
];

/**
 * Run every policy rule against a dispute/order pair.
 * Used by the deterministic policy checker (lib/agent/checkers/policyChecker.ts).
 */
export async function evaluatePolicies(
  dispute: Dispute,
  order: Order
): Promise<PolicyViolation[]> {
  // TODO: extend with per-store / per-region policy configuration.
  return POLICY_RULES.map((rule) => rule.evaluate(dispute, order)).filter(
    (violation): violation is PolicyViolation => violation !== null
  );
}

/** Rules that only gate on human approval without affecting eligibility. */
export function getEscalationRules(): PolicyRule[] {
  return POLICY_RULES.filter((rule) => rule.kind === "escalation");
}
