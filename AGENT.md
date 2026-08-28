# AGENT.md — E-Commerce Support Agent Context

> **Read this file before modifying any code in `lib/agent/` or `lib/sor/`.**
> This document is the single source of truth for LLMs and humans working on
> this repository. It defines what the agent is allowed to do, how it is
> structured, and which constraints are non-negotiable.

---

## 1. System Specifications

| Property            | Value                                                            |
| ------------------- | ---------------------------------------------------------------- |
| Project             | `ecommerce-agent-sor` — enterprise support agent for an e-commerce store |
| Framework           | Next.js 14 (App Router) + TypeScript (strict)                    |
| Agent pattern       | Panaversity Agent Factory: SOR + Harness + Loops + Checkers + Tools |
| Reasoning loop      | `lib/agent/loops/supportLoop.ts` (intent router → Sub-Agents)    |
| Session lifecycle   | `lib/agent/harness.ts` (`executeTurn`, HITL gate, decision history) |
| Domain types        | `types/agent.ts` (`Order`, `Dispute`, `AgentState`, `AuditCheckResult`) |

### Design principle — "Trusting the Checker"

The LLM is creative but **unreliable**. Every policy decision is made by a
**deterministic checker** over the System of Record. The LLM (or the routing
loop) may *phrase* outcomes, but must never *decide* them. Same inputs always
produce the same audit result.

---

## 2. Core Architecture Mapping

```
app/api/agent/route.ts        ← HTTP entrypoint → harness.executeTurn()
lib/
├── sor/                      ← SYSTEM OF RECORD (source of truth)
│   ├── orders.ts             ← orders & tracking data (Shopify-backed)
│   └── policies.ts           ← POLICY_RULES: RET-30D, ESC-300, DIG-NR
├── agent/
│   ├── harness.ts            ← session lifecycle + human-approval gate
│   ├── loops/supportLoop.ts  ← intent classification → routes to Sub-Agents
│   ├── checkers/policyChecker.ts  ← DETERMINISTIC verifier (checkPolicy)
│   ├── tools/
│   │   ├── shopifyTools.ts   ← get_order, get_customer_orders, get_tracking
│   │   └── stripeTools.ts    ← draft_dispute_response, process_refund
│   └── subagents/            ← SPECIALIZED SUB-AGENTS (one intent domain each)
│       ├── logisticsAgent.ts ← tracking & delivery queries
│       ├── refundAgent.ts    ← refund policy validation & processing
│       └── disputeAgent.ts   ← high-value disputes & merchant escalation
└── agent/auditLog.ts         ← TurnOutcome / TurnContext for the audit trail
```

### Data flow per turn

1. **Harness** (`harness.ts`) loads/creates `AgentState` and calls the loop.
2. **Support Loop** classifies user intent and routes to a **Sub-Agent**:
   - tracking/shipping keywords → `logisticsAgent`
   - refund/return/dispute keywords → `refundAgent`
3. **Sub-Agent** executes SOR-backed **Tools** (`get_order`, `get_tracking`,
   `process_refund`, …).
4. Any refund path runs through the deterministic **Checker**
   (`checkPolicy`) first; its `AuditCheckResult` is ground truth.
5. If the checker sets `requiresHumanApproval` (e.g. ESC-300), control moves
   to the **disputeAgent**, which drafts a response via
   `draft_dispute_response` and marks the state `awaiting_approval`.
6. **Harness** records the decision in `decisionHistory` and persists state.

---

## 3. Agent Governance Rules

These rules are **non-negotiable**. Violations are build-blocking review
failures.

1. **Never bypass the deterministic checker.** No refund, partial or full,
   may be processed without an eligible `AuditCheckResult` from `checkPolicy`.
2. **Never execute irreversible actions ungated.** `process_refund` refuses
   to run without `approvedByHuman`. Policy pre-approved refunds below the
   escalation threshold may set this flag only because the checker already
   approved the exact amount.
3. **Respect the Human-in-the-Loop gate.** When `requiresHumanApproval` is
   true (ESC-300), the agent must escalate — never self-approve, retry with a
   different amount, or split the refund into smaller chunks.
4. **The LLM never invents policy.** Policy lives only in
   `lib/sor/policies.ts`. Adding, editing, or "softening" a rule happens
   there, behind review — not in prompts, replies, or sub-agents.
5. **Trust the SOR.** Order amounts, dates, and items come from the System of
   Record. Never accept a customer-stated amount or date as input to a tool.
6. **Every turn is auditable.** Each outcome carries a `TurnOutcome` and
   `TurnContext` recorded by the harness.
7. **Fail closed.** On tool failure or unknown order, deny/refuse politely;
   do not guess or fabricate results.

---

## 4. Sub-Agent Definitions

The support loop is no longer monolithic: intents are routed to specialized
sub-agents in `lib/agent/subagents/`.

### Logistics Sub-Agent — `logisticsAgent.ts`

- **Scope:** tracking status, shipping, delivery, shipment queries.
- **Tools:** `get_tracking`, `get_order` (read-only, safe).
- **Guarantees:** read-only — can never mutate money or orders. Falls back to
  a general status summary when no explicit tracking intent is detected.

### Refund Sub-Agent — `refundAgent.ts`

- **Scope:** refund/return requests that pass through policy validation.
- **Tools:** `checkPolicy` (checker), `process_refund` (irreversible).
- **Contract:**
  - Always builds a `Dispute` and audits it with `checkPolicy` first.
  - Ineligible (`RET-30D`, `DIG-NR` violations) → refuse, cite the rule IDs.
  - `requiresHumanApproval` (ESC-300) → delegate to the Dispute Sub-Agent.
  - Eligible & under $300.00 → process refund via Stripe tool only.

### Dispute Sub-Agent — `disputeAgent.ts`

- **Scope:** high-value disputes ($300.00+) and merchant escalation paths.
- **Tools:** `checkPolicy`, `draft_dispute_response` (safe/drafting).
- **Contract:**
  - Never processes refunds itself; it prepares materials for a human.
  - Drafts a merchant-facing response using the checker's reasoning.
  - Sets state to `awaiting_approval` / `humanApprovalRequired = true` so the
    harness HITL gate engages.

---

## 5. Policy Constraints (LLMs MUST respect these)

Policy rules live in `lib/sor/policies.ts` and are enforced by
`lib/agent/checkers/policyChecker.ts`. The agent applies them verbatim.

### `RET-30D` — 30-Day Return Window (eligibility)

A return/refund must be requested within **30 days of delivery** (or of
purchase if not yet delivered). Older orders are **ineligible**. The agent
must refuse and explain the violation; it must not offer exceptions,
store credit workarounds, or manual overrides.

### `ESC-300` — High-Value Escalation (escalation)

Orders of **$300.00 or more** require **explicit human approval** before any
refund. Even when otherwise eligible, the agent must route the case to the
Dispute Sub-Agent, draft a response, and stop at `awaiting_approval`. It must
never process, promise, or partially issue such a refund autonomously.

### `DIG-NR` — Digital Items Non-Refundable (eligibility)

Digital items (licenses, gift cards, downloads — `item.isDigital === true`)
are **non-refundable once delivered**. The agent must refuse these refunds
and cite the rule; it must not treat digital goods as returnable regardless
of the customer's stated reason.

---

## 6. Instructions for LLMs Editing This Codebase

- Keep each Sub-Agent focused on its declared scope; add new intents as new
  sub-agents plus a routing rule in `supportLoop.ts`, not as inline branches.
- Tool contracts (`name`/`description`/input shapes) are stable APIs shared
  with future LLM tool-calling clients — don't rename them casually.
- Preserve the checker-first ordering: **audit → gate → act**.
- After any change to the agent layer, run `npm run build`; zero TypeScript
  errors is a merge requirement.
