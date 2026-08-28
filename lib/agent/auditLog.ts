/**
 * Agent Audit Log — governance store.
 *
 * Records every agent turn for the Store Owner Governance Portal:
 * metrics, pending HITL approvals, and the full audit trail.
 *
 * State lives on `globalThis` because Next.js compiles each route as a
 * separate bundle (and HMR re-evaluates modules in dev); a plain
 * module-level array would be duplicated per route and the dashboard
 * would see an empty feed.
 * TODO: swap for a durable store (Redis/DB) in production.
 */

import type { PolicyViolation } from "@/types/agent";

export type TurnOutcome =
  | "refund_processed"
  | "hitl_escalated"
  | "policy_violation"
  | "tracking"
  | "general";

export interface TurnContext {
  orderId?: string;
  amount?: number;
  disputeId?: string;
}

export interface AuditTrailEntry {
  id: string;
  sessionId: string;
  timestamp: string; // ISO 8601
  userMessage: string;
  reply: string;
  outcome: TurnOutcome;
  context: TurnContext;
  violations: PolicyViolation[];
  confidenceScore: number | null; // null when no policy audit ran
}

export interface PendingApproval {
  id: string;
  sessionId: string;
  orderId: string;
  amount: number;
  reason: string;
  requestedAt: string; // ISO 8601
  status: "pending" | "resolved";
}

export interface GovernanceMetrics {
  totalAutomatedRefunds: number;
  escalatedToHuman: number;
  policyViolationsPrevented: number;
}

interface AuditStore {
  trail: AuditTrailEntry[];
  pendingApprovals: PendingApproval[];
  counter: number;
}

const GLOBAL_KEY = "__ecommerceAgentAuditStore__";

function getStore(): AuditStore {
  const globalRef = globalThis as typeof globalThis & {
    [GLOBAL_KEY]?: AuditStore;
  };
  if (!globalRef[GLOBAL_KEY]) {
    globalRef[GLOBAL_KEY] = { trail: [], pendingApprovals: [], counter: 0 };
  }
  return globalRef[GLOBAL_KEY];
}

function nextId(prefix: string): string {
  const store = getStore();
  store.counter += 1;
  return `${prefix}-${store.counter.toString().padStart(6, "0")}`;
}

/** Record one completed agent turn into the governance log. */
export function recordTurn(
  sessionId: string,
  userMessage: string,
  reply: string,
  outcome: TurnOutcome,
  context: TurnContext,
  violations: PolicyViolation[],
  confidenceScore: number | null
): void {
  const store = getStore();
  store.trail.push({
    id: nextId("TRN"),
    sessionId,
    timestamp: new Date().toISOString(),
    userMessage,
    reply,
    outcome,
    context,
    violations,
    confidenceScore,
  });
}

/** Register a $300+ order awaiting human review (HITL gate). */
export function recordPendingApproval(
  sessionId: string,
  orderId: string,
  amount: number,
  reason: string
): void {
  const store = getStore();
  // Avoid duplicates if the same dispute is escalated twice.
  const exists = store.pendingApprovals.some(
    (approval) => approval.orderId === orderId && approval.status === "pending"
  );
  if (!exists) {
    store.pendingApprovals.push({
      id: nextId("APR"),
      sessionId,
      orderId,
      amount,
      reason,
      requestedAt: new Date().toISOString(),
      status: "pending",
    });
  }
}

/** Resolve a pending approval after human review. */
export function resolveApproval(approvalId: string): boolean {
  const approval = getStore().pendingApprovals.find((a) => a.id === approvalId);
  if (!approval) return false;
  approval.status = "resolved";
  return true;
}

/** Headline metrics for the governance dashboard. */
export function getMetrics(): GovernanceMetrics {
  const store = getStore();
  return {
    totalAutomatedRefunds: store.trail.filter((e) => e.outcome === "refund_processed")
      .length,
    escalatedToHuman:
      store.trail.filter((e) => e.outcome === "hitl_escalated").length +
      store.pendingApprovals.filter((a) => a.status === "pending").length,
    policyViolationsPrevented: store.trail.filter(
      (e) => e.outcome === "policy_violation"
    ).length,
  };
}

/** Newest-first audit trail (most recent 100 turns). */
export function getTrail(): AuditTrailEntry[] {
  return [...getStore().trail].reverse().slice(0, 100);
}

/** Pending HITL approvals, newest first. */
export function getPendingApprovals(): PendingApproval[] {
  return getStore()
    .pendingApprovals.filter((a) => a.status === "pending")
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}
