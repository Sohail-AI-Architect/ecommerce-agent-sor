/**
 * Core domain types for the Panaversity Agent Factory enterprise pattern.
 *
 * These types are shared across the System of Record (SOR) layer and the
 * Agentic Architecture layer (harness, loops, checkers, tools).
 */

/** A customer order as stored in the System of Record (e.g. Shopify). */
export interface Order {
  id: string;
  customerId: string;
  amount: number;
  status: OrderStatus;
  items: OrderItem[];
  purchaseDate: string; // ISO 8601 date string
  /** ISO 8601 timestamp when the order was delivered, once known. */
  deliveredAt?: string;
  returnWindowDays: number;
}

export type OrderStatus = "pending" | "paid" | "shipped" | "delivered" | "cancelled";

export interface OrderItem {
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
  /** Digital items (licenses, gift cards, downloads) are non-refundable. */
  isDigital?: boolean;
}

/** A dispute (return / chargeback) raised against an order. */
export interface Dispute {
  id: string;
  orderId: string;
  reason: DisputeReason;
  status: DisputeStatus;
  userEvidence: string;
  policyAuditResult?: AuditCheckResult;
  riskScore: number; // 0 - 100
}

export type DisputeReason =
  | "damaged_item"
  | "not_received"
  | "wrong_item"
  | "not_as_described"
  | "duplicate_charge"
  | "other";

export type DisputeStatus =
  | "open"
  | "under_review"
  | "approved"
  | "rejected"
  | "escalated"
  | "resolved";

/**
 * Conversation state tracked by the agent harness across a session,
 * used to resume reasoning loops and decide when a human must step in.
 */
export interface AgentState {
  sessionId: string;
  currentStep: AgentStep;
  decisionHistory: DecisionRecord[];
  humanApprovalRequired: boolean;
}

export type AgentStep =
  | "greeting"
  | "collecting_evidence"
  | "auditing_policy"
  | "drafting_response"
  | "awaiting_approval"
  | "processing_refund"
  | "closed";

export interface DecisionRecord {
  step: AgentStep;
  timestamp: string; // ISO 8601
  summary: string;
}

/**
 * Result of running the deterministic policy checker against a dispute.
 * The agent trusts this audit result rather than re-verifying itself.
 */
export interface AuditCheckResult {
  isEligible: boolean;
  ruleViolations: PolicyViolation[];
  confidenceScore: number; // 0 - 1
  reasoning: string;
  /** True when policy mandates Human-in-the-Loop approval before refunds. */
  requiresHumanApproval?: boolean;
}

export interface PolicyViolation {
  ruleId: string;
  description: string;
}
