/**
 * Policy Checker — the deterministic verifier ("Trusting the Checker").
 *
 * The LLM is creative but unreliable; policy decisions must never depend on
 * it. This module evaluates a dispute purely against the SOR policy rules
 * and returns an AuditCheckResult that the agent *trusts* as ground truth.
 *
 * Eligibility rules (e.g. RET-30D, DIG-NR) decide refund eligibility.
 * Escalation rules (e.g. ESC-300) keep the dispute eligible but force
 * Human-in-the-Loop approval before any irreversible action.
 */

import type { AuditCheckResult, Dispute, Order } from "@/types/agent";
import { POLICY_RULES, evaluatePolicies } from "@/lib/sor/policies";

/**
 * Deterministically audit a dispute against store policy.
 * Same inputs always produce the same output — no LLM involved.
 */
export async function checkPolicy(
  dispute: Dispute,
  order: Order
): Promise<AuditCheckResult> {
  // TODO: add risk scoring heuristics and per-store rule overrides.
  const ruleViolations = await evaluatePolicies(dispute, order);

  const eligibilityRuleIds = new Set(
    POLICY_RULES.filter((rule) => rule.kind === "eligibility").map((rule) => rule.id)
  );

  const eligibilityViolations = ruleViolations.filter((v) =>
    eligibilityRuleIds.has(v.ruleId)
  );
  const escalationViolations = ruleViolations.filter(
    (v) => !eligibilityRuleIds.has(v.ruleId)
  );

  const isEligible = eligibilityViolations.length === 0;
  const requiresHumanApproval = escalationViolations.length > 0;

  return {
    isEligible,
    requiresHumanApproval,
    ruleViolations,
    confidenceScore: isEligible ? 1.0 : 0.0,
    reasoning: buildReasoning(isEligible, ruleViolations),
  };
}

function buildReasoning(
  isEligible: boolean,
  violations: { ruleId: string; description: string }[]
): string {
  if (violations.length === 0) {
    return "Dispute passes all return & chargeback policy rules.";
  }

  const parts: string[] = [];
  if (!isEligible) {
    parts.push(
      `Dispute violates ${violations.length} policy rule(s): ${violations
        .map((v) => v.ruleId)
        .join(", ")}.`
    );
  } else {
    parts.push(
      "Dispute is eligible, but human approval is required by escalation rules."
    );
  }

  return parts.join(" ") + ` Details: ${violations.map((v) => v.description).join(" | ")}`;
}
