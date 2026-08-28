# SKILL.md — Agent Tool & Skill Specification

> **Read this file before adding, renaming, or modifying any tool or sub-agent.**
> This document is the single source of truth for tool contracts, safety
> guardrails, and example execution traces. Every signature here must match
> the implementation in `lib/agent/tools/` and `lib/agent/checkers/` exactly.

---

## 1. Tool & Skill Declarations

### 1.1 `get_order`

| Property       | Value                                                                   |
| -------------- | ----------------------------------------------------------------------- |
| **Name**       | `get_order`                                                             |
| **Source**     | `lib/agent/tools/shopifyTools.ts` → `lib/sor/orders.ts:getOrderById`    |
| **Description**| Fetch an order from the System of Record by its ID.                     |
| **Safety**     | Read-only. No side effects. Can be called autonomously by any agent.    |

#### Parameters

```ts
interface GetOrderInput {
  orderId: string;  // Order ID, e.g. "ORD-1001"
}
```

#### Return Type

```ts
Promise<Order | null>
```

Where `Order` (from `types/agent.ts`) is:

```ts
interface Order {
  id: string;
  customerId: string;
  amount: number;
  status: "pending" | "paid" | "shipped" | "delivered" | "cancelled";
  items: OrderItem[];
  purchaseDate: string;       // ISO 8601
  deliveredAt?: string;       // ISO 8601 — undefined if not yet delivered
  returnWindowDays: number;
}

interface OrderItem {
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
  isDigital?: boolean;        // true for licenses, downloads, gift cards
}
```

Returns `null` when no order matches the given ID.

---

### 1.2 `get_tracking`

| Property       | Value                                                                        |
| -------------- | ---------------------------------------------------------------------------- |
| **Name**       | `get_tracking`                                                               |
| **Source**     | `lib/agent/tools/shopifyTools.ts` → `lib/sor/orders.ts:getTrackingInfo`      |
| **Description**| Fetch carrier tracking information for an order.                             |
| **Safety**     | Read-only. No side effects. Can be called autonomously by any agent.         |

#### Parameters

```ts
// Identical shape to GetOrderInput
type GetTrackingInput = {
  orderId: string;  // Order ID, e.g. "ORD-1003"
};
```

#### Return Type

```ts
Promise<TrackingInfo | null>
```

Where `TrackingInfo` (from `lib/sor/orders.ts`) is:

```ts
interface TrackingInfo {
  carrier: string;              // e.g. "GlobalPost Express"
  trackingNumber: string;       // e.g. "TRK-998877"
  status: string;               // e.g. "in_transit", "delivered"
  trackingUrl: string;          // Carrier tracking URL
  estimatedDelivery?: string;   // ISO 8601 — present while in transit
  lastUpdated: string;          // ISO 8601
}
```

Returns `null` when no tracking record exists for the given order.

---

### 1.3 `get_customer_orders`

| Property       | Value                                                                          |
| -------------- | ------------------------------------------------------------------------------ |
| **Name**       | `get_customer_orders`                                                          |
| **Source**     | `lib/agent/tools/shopifyTools.ts` → `lib/sor/orders.ts:getOrdersByCustomerId`  |
| **Description**| List all orders belonging to a customer.                                       |
| **Safety**     | Read-only. No side effects. Can be called autonomously by any agent.           |

#### Parameters

```ts
interface GetCustomerOrdersInput {
  customerId: string;  // Customer ID, e.g. "cust_001"
}
```

#### Return Type

```ts
Promise<Order[]>
```

Returns an empty array when no orders exist for the customer.

---

### 1.4 `checkPolicy`

| Property       | Value                                                                      |
| -------------- | -------------------------------------------------------------------------- |
| **Name**       | `checkPolicy`                                                              |
| **Source**     | `lib/agent/checkers/policyChecker.ts` → `lib/sor/policies.ts:evaluatePolicies` |
| **Description**| Deterministic policy auditor engine for RET-30D, ESC-300, DIG-NR.          |
| **Safety**     | Read-only. Pure function over (Dispute, Order). No side effects.           |

> **This is the deterministic checker ("Trusting the Checker").** The LLM is
> creative but unreliable. Every policy decision must be made by this function
> over the System of Record. Same inputs always produce the same output.

#### Parameters

```ts
function checkPolicy(dispute: Dispute, order: Order): Promise<AuditCheckResult>
```

**Dispute** (from `types/agent.ts`):

```ts
interface Dispute {
  id: string;
  orderId: string;
  reason: DisputeReason;
  status: DisputeStatus;
  userEvidence: string;
  policyAuditResult?: AuditCheckResult;
  riskScore: number;              // 0 - 100
}

type DisputeReason =
  | "damaged_item"
  | "not_received"
  | "wrong_item"
  | "not_as_described"
  | "duplicate_charge"
  | "other";

type DisputeStatus =
  | "open" | "under_review" | "approved" | "rejected" | "escalated" | "resolved";
```

#### Return Type

```ts
interface AuditCheckResult {
  isEligible: boolean;
  requiresHumanApproval?: boolean;
  ruleViolations: PolicyViolation[];
  confidenceScore: number;        // 0 - 1
  reasoning: string;
}

interface PolicyViolation {
  ruleId: string;
  description: string;
}
```

#### Decision Matrix

| `isEligible` | `requiresHumanApproval` | Meaning | Agent Action |
|:---:|:---:|---|---|
| `false` | `false` | Ineligible (RET-30D / DIG-NR violation) | Refuse refund, cite rule ID |
| `true` | `true` | Eligible but high-value (ESC-300) | Delegate to Dispute Sub-Agent |
| `true` | `false` | Eligible, under threshold | Process refund via Stripe tool |
| `false` | `true` | *Never occurs* (mutually exclusive rule kinds) | N/A |

---

### 1.5 `process_refund`

| Property       | Value                                                                    |
| -------------- | ------------------------------------------------------------------------ |
| **Name**       | `process_refund`                                                         |
| **Source**     | `lib/agent/tools/stripeTools.ts`                                         |
| **Description**| Process a refund for an approved dispute. Requires explicit human approval. |
| **Safety**     | **IRREVERSIBLE.** Refuses to run without `approvedByHuman: true`.        |

#### Parameters

```ts
interface ProcessRefundInput {
  disputeId: string;              // e.g. "DSP-ORD-1001"
  orderId: string;                // e.g. "ORD-1001"
  amount: number;                 // Refund amount in dollars, e.g. 120.00
  approvedByHuman: boolean;       // Must be true for execution to proceed
}
```

#### Return Type

```ts
Promise<{ refundId: string; status: "succeeded" | "blocked" }>
```

- `status: "succeeded"` — Refund processed. `refundId` is set to `re_<disputeId>`.
- `status: "blocked"` — Refund refused. `refundId` is empty string.

#### Guardrail

If `approvedByHuman` is `false`, the implementation **immediately** returns
`{ refundId: "", status: "blocked" }` without calling any external API. This
is the hard gate: no code path can bypass it.

---

### 1.6 `draft_dispute_response`

| Property       | Value                                                                        |
| -------------- | ---------------------------------------------------------------------------- |
| **Name**       | `draft_dispute_response`                                                     |
| **Source**     | `lib/agent/tools/stripeTools.ts`                                             |
| **Description**| Draft a dispute response text based on the policy audit result for human review. |
| **Safety**     | Safe (no monetary side effects). Autonomous use allowed.                     |

> Used by the Dispute Sub-Agent to prepare merchant-facing materials.
> The draft must include the checker's `reasoning`, never the LLM's own judgment.

#### Parameters

```ts
interface DraftDisputeResponseInput {
  disputeId: string;              // e.g. "DSP-ORD-1002"
  orderId: string;                // e.g. "ORD-1002"
  policyReasoning: string;        // From AuditCheckResult.reasoning (checker output)
}
```

#### Return Type

```ts
interface DisputeDraft {
  disputeId: string;              // Echoed back
  draftText: string;              // Merchant-facing response body
}
```

---

## 2. Safety & Guardrail Contracts

### 2.1 Mandatory Execution Order

The following sequence is **non-negotiable**. No tool, sub-agent, or LLM
override may skip or reorder these steps:

```
┌─────────────────────────────────────────────────────────────┐
│  1. get_order          ← Resolve order from System of Record│
│  2. checkPolicy        ← Deterministic audit (ground truth)  │
│  3. Decision gate:                                                │
│       ├─ isEligible=false     → REFUSE. Cite rule IDs.         │
│       ├─ requiresHumanApproval=true → DELEGATE to disputeAgent │
│       └─ isEligible=true, no escalation                        │
│  4. process_refund     ← ONLY if steps 1-3 all pass           │
│       └─ approvedByHuman MUST be true                          │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 `process_refund` Execution Constraints

`process_refund` **CANNOT** be executed directly without all of the following:

1. **`checkPolicy` has been called** and returned `isEligible: true`.
2. **`requiresHumanApproval` is `false`** — OR a human has explicitly approved
   the refund via the harness HITL gate (in which case `approvedByHuman` is
   set to `true` by the harness, never by the sub-agent).
3. **`approvedByHuman` is `true`** in the input. This is the hard gate in
   `stripeTools.ts`: if `approvedByHuman` is `false`, the function returns
   `{ refundId: "", status: "blocked" }` without calling any external API.

Violating any of these constraints is a build-blocking review failure.

### 2.3 Policy Rules — Hard Constraints

| Rule ID    | Kind         | Constraint                                                                 |
| ---------- | ------------ | -------------------------------------------------------------------------- |
| `RET-30D`  | Eligibility  | Return/refund must be requested within 30 days of delivery (or purchase if not yet delivered). No exceptions, store credit workarounds, or manual overrides. |
| `ESC-300`  | Escalation   | Orders ≥ $300.00 require explicit human approval. Agent must never self-approve, retry with a different amount, or split the refund. |
| `DIG-NR`   | Eligibility  | Digital items (`item.isDigital === true`) are non-refundable once delivered. Must refuse and cite rule. |

### 2.4 Sub-Agent Scope Restrictions

| Sub-Agent            | Allowed Tools                        | Prohibited Actions                     |
| -------------------- | ------------------------------------ | -------------------------------------- |
| Logistics Sub-Agent  | `get_order`, `get_tracking`, `get_customer_orders` | Cannot call `checkPolicy`, `process_refund`, or any Stripe tool |
| Refund Sub-Agent     | `checkPolicy`, `process_refund`      | Cannot call `draft_dispute_response` directly; delegates to Dispute Sub-Agent |
| Dispute Sub-Agent    | `checkPolicy`, `draft_dispute_response` | Cannot call `process_refund`; never processes refunds itself |

---

## 3. Example Execution Traces

### Trace 1: Tracking Query (Logistics Sub-Agent)

```
User: "Where is my order ORD-1003?"

→ supportLoop: detectOrderId("Where is my order ORD-1003?") → "ORD-1003"
→ supportLoop: get_order({ orderId: "ORD-1003" })
    ↳ Returns: { id: "ORD-1003", status: "shipped", amount: 299.00, ... }
→ supportLoop: TRACKING_INTENT_PATTERN matches ("where") → route to logisticsAgent
→ logisticsAgent: get_tracking({ orderId: "ORD-1003" })
    ↳ Returns: {
        carrier: "Meridian Logistics",
        trackingNumber: "TRK-998877",
        status: "in_transit",
        trackingUrl: "https://tracking.meridian.example/TRK-998877",
        estimatedDelivery: "2026-08-30T...",
        lastUpdated: "2026-08-25T..."
      }

Reply: "Order ORD-1003 is currently "in_transit" with Meridian Logistics
        (tracking TRK-998877). Estimated delivery: Thu Aug 30 2026.
        Track it here: https://tracking.meridian.example/TRK-998877"

Outcome: tracking | State: closed
```

---

### Trace 2: Eligible Refund Under Threshold (Refund Sub-Agent)

```
User: "I want a refund for ORD-1001, the earbuds arrived damaged"

→ supportLoop: detectOrderId(...) → "ORD-1001"
→ supportLoop: get_order({ orderId: "ORD-1001" })
    ↳ Returns: { id: "ORD-1001", amount: 120.00, deliveredAt: "5 days ago", ... }
→ supportLoop: REFUND_INTENT_PATTERN matches ("refund") → route to refundAgent
→ refundAgent: inferDisputeReason("...damaged...") → "damaged_item"
→ refundAgent: checkPolicy(
      { id: "DSP-ORD-1001", orderId: "ORD-1001", reason: "damaged_item", ... },
      { id: "ORD-1001", amount: 120.00, deliveredAt: "5 days ago", ... }
    )
    ↳ Returns: {
        isEligible: true,               // RET-30D passes (5 days < 30 days)
        requiresHumanApproval: false,   // $120 < $300 threshold
        ruleViolations: [],
        confidenceScore: 1.0,
        reasoning: "Dispute passes all return & chargeback policy rules."
      }
→ refundAgent: processRefund(
      { disputeId: "DSP-ORD-1001", orderId: "ORD-1001", amount: 120.00, approvedByHuman: true }
    )
    ↳ Returns: { refundId: "re_DSP-ORD-1001", status: "succeeded" }

Reply: "Good news! Your refund of $120.00 for order ORD-1001 has been approved
        and processed (re_DSP-ORD-1001). Please allow 3–5 business days for
        it to appear on your statement."

Outcome: refund_processed | State: closed | Audit: isEligible=true
```

---

### Trace 3: Ineligible Refund — Past Return Window (Refund Sub-Agent)

```
User: "I need a refund for ORD-1002, never received it"

→ supportLoop: detectOrderId(...) → "ORD-1002"
→ supportLoop: get_order({ orderId: "ORD-1002" })
    ↳ Returns: { id: "ORD-1002", amount: 450.00, deliveredAt: "45 days ago", ... }
→ supportLoop: REFUND_INTENT_PATTERN matches ("refund") → route to refundAgent
→ refundAgent: inferDisputeReason("...never received...") → "not_received"
→ refundAgent: checkPolicy(
      { id: "DSP-ORD-1002", reason: "not_received", ... },
      { id: "ORD-1002", amount: 450.00, deliveredAt: "45 days ago", ... }
    )
    ↳ Returns: {
        isEligible: false,              // RET-30D VIOLATION: 45 days > 30 days
        requiresHumanApproval: false,
        ruleViolations: [{
          ruleId: "RET-30D",
          description: "Order reference date is 45 days old, exceeding the 30-day return window."
        }],
        confidenceScore: 0.0,
        reasoning: "Dispute violates 1 policy rule(s): RET-30D. Details: ..."
      }

Reply: "I'm sorry, but order ORD-1002 is not eligible for a refund. Order
        reference date is 45 days old, exceeding the 30-day return window."

Outcome: policy_violation | State: closed | Audit: isEligible=false
```

---

### Trace 4: High-Value Escalation — ESC-300 (Refund → Dispute Sub-Agent)

```
User: "I want a refund for ORD-1002, the monitor doesn't match what I ordered"

→ supportLoop: detectOrderId(...) → "ORD-1002"
→ supportLoop: get_order({ orderId: "ORD-1002" })
    ↳ Returns: { id: "ORD-1002", amount: 450.00, deliveredAt: "45 days ago", ... }
→ supportLoop: REFUND_INTENT_PATTERN matches → route to refundAgent
→ refundAgent: checkPolicy(
      { id: "DSP-ORD-1002", reason: "not_as_described", ... },
      { id: "ORD-1002", amount: 450.00, ... }
    )
    ↳ Returns: {
        isEligible: false,              // RET-30D violation (45 days > 30)
        requiresHumanApproval: false,
        ruleViolations: [{ ruleId: "RET-300" ... }],
        ...
      }
→ refundAgent: audit.isEligible=false → refuse (trace ends here for this reason)

NOTE: In the real fixture, ORD-1002 is BOTH past the return window AND $450+.
If it were only ESC-300 (e.g. a hypothetical $400 order delivered 20 days ago):

    ↳ audit.isEligible=true, audit.requiresHumanApproval=true
    → refundAgent delegates to disputeAgent
    → disputeAgent: draft_disputeResponse(
          { disputeId: "DSP-ORD-1002", orderId: "ORD-1002",
            policyReasoning: "Dispute is eligible, but human approval is required..." }
        )
      ↳ Returns: { disputeId: "DSP-ORD-1002", draftText: "We reviewed order..." }

    Reply: "Order ORD-1002 ($450.00) appears eligible, but its value exceeds our
            $300.00 threshold, so it has been escalated to a human specialist..."

    Outcome: hitl_escalated | State: awaiting_approval | humanApprovalRequired: true
```

---

### Trace 5: Digital Item Non-Refundable (Refund Sub-Agent)

```
User: "I want a refund for the Icon Design Asset Bundle on ORD-1002"

→ refundAgent: checkPolicy(
      { id: "DSP-ORD-1002", reason: "other", ... },
      { id: "ORD-1002", items: [
          { sku: "SKU-MONITOR-27", isDigital: false },
          { sku: "SKU-DESIGN-BUNDLE", isDigital: true }
        ], ... }
    )
    ↳ Returns: {
        isEligible: false,              // DIG-NR: digital item is non-refundable
        ruleViolations: [{
          ruleId: "DIG-NR",
          description: "Digital items (SKU-DESIGN-BUNDLE) are non-refundable..."
        }],
        ...
      }

Reply: "I'm sorry, but order ORD-1002 is not eligible for a refund. Digital items
        (SKU-DESIGN-BUNDLE) are non-refundable and cannot be returned."

Outcome: policy_violation | State: closed | Audit: isEligible=false
```

---

### Trace 6: Unknown Order (Support Loop)

```
User: "I need help with ORD-9999"

→ supportLoop: detectOrderId(...) → "ORD-9999"
→ supportLoop: get_order({ orderId: "ORD-9999" })
    ↳ Returns: null

Reply: "I couldn't find an order with ID ORD-9999. Please double-check the
        number and try again."

Outcome: general | State: closed
```

---

### Trace 7: No Order ID Provided (Support Loop)

```
User: "Hi, I need help"

→ supportLoop: detectOrderId("Hi, I need help") → null

Reply: "I can help with order tracking and refunds. Could you share your
        order ID (e.g. ORD-1001)?"

Outcome: general | State: collecting_evidence
```

---

## 4. Tool Registry Quick Reference

The tool registries in `shopifyTools` and `stripeTools` expose these tools
to the agent loop (and future LLM tool-calling clients):

```ts
// lib/agent/tools/shopifyTools.ts
shopifyTools = [
  { name: "get_order",           execute: getOrder },
  { name: "get_customer_orders", execute: getCustomerOrders },
  { name: "get_tracking",        execute: getTracking },
]

// lib/agent/tools/stripeTools.ts
stripeTools = [
  { name: "draft_dispute_response", execute: draftDisputeResponse },
  { name: "process_refund",         execute: processRefund },
]
```

### Naming Stability

Tool names (`get_order`, `process_refund`, etc.) are **stable APIs** shared
with future LLM tool-calling clients. Do not rename them without updating
this file, the registries, and every sub-agent that references them.
