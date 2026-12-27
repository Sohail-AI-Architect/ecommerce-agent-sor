# E-Commerce Agent SOR

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?logo=tailwindcss&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)
![CI](https://github.com/Sohail-AI-Architect/ecommerce-agent-sor/actions/workflows/ci.yml/badge.svg)

A Next.js support-agent demo that combines a System of Record (SOR), deterministic policy checking, human-in-the-loop escalation, and an auditable merchant dashboard. The LLM-style flow can phrase outcomes, but policy decisions stay deterministic: same inputs produce the same audit result.

## Try the demo

Ask for the status of ORD-1003. Compare the returned facts with the source record, then try a request that needs human approval.

[Open the demo](https://ecommerce-agent-sor.vercel.app) · [Inspect CI runs](https://github.com/Sohail-AI-Architect/ecommerce-agent-sor/actions)

## What This Solves

Customer-support automation becomes risky when refund decisions are hidden inside prompts. This project separates concerns:

- **SOR** holds the source of truth (orders, tracking, policies).
- **Deterministic checker** decides policy outcomes.
- **Harness + loop + sub-agents** route requests and execute tools.
- **Audit trail + dashboard** make decisions visible and governable.

## Architecture

```mermaid
flowchart LR
    A[Customer chat / API request] --> B[Harness\nsession + HITL gate]
    B --> C[Support loop\nintent routing]
    C --> D[Sub-agents\nlogistics / refund / dispute]
    D --> E[Tools\nShopify + Stripe]
    E --> F[System of Record\norders + policies]
    D --> G[Policy checker\nRET-30D / ESC-300 / DIG-NR]
    G --> H[Audit log / decision history]
    H --> I[Merchant governance dashboard]
    G -->|$300+ escalation| J[Human approval required]
```

## Preserved Governance Rules

| Rule | Description |
|---|---|
| **RET-30D** | Returns must be requested within 30 days of delivery. Older orders are ineligible. |
| **ESC-300** | Orders >= $300 require explicit human approval before any refund. |
| **DIG-NR** | Digital items (licenses, gift cards, downloads) are non-refundable once delivered. |

## Key Interfaces

- **Customer Support Portal (`/chat`)**: chat UI that calls `POST /api/agent` and renders deterministic policy audit badges.
- **Merchant Governance Dashboard (`/dashboard`)**: metrics, HITL approval queue, and near-real-time audit trail from `GET /api/audit`.
- **Agent specs**: see [`AGENT.md`](./AGENT.md) and [`SKILL.md`](./SKILL.md) for contracts and tool/guardrail details.

## Screenshots

### Customer Support Chat
![Customer support chat](./docs/screenshots/chat-desktop.jpg)

### Merchant Governance Dashboard
![Merchant governance dashboard](./docs/screenshots/dashboard-desktop.jpg)

## Try It Locally

```bash
npm ci
npm run dev
```

No runtime environment variables are required. Open [http://localhost:3000](http://localhost:3000).

## Example API Calls

```bash
# Damaged-item refund for ORD-1001 (under $300, eligible)
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d '{"message": "I received a damaged item in order ORD-1001, I would like a refund please"}'

# Refund request for ORD-1002 (eligible order)
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d '{"message": "I want a refund for order ORD-1002"}'

# Tracking query for ORD-1003
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d '{"message": "Where is my order ORD-1003? Can you check the tracking?"}'
```

## Project Structure

```text
app/
  api/agent/route.ts            # HTTP entrypoint -> harness.executeTurn()
  api/audit/route.ts            # Governance feed for dashboard
  chat/page.tsx                 # Customer support portal
  dashboard/page.tsx            # Merchant governance portal
lib/
  sor/                          # System of Record (source of truth)
  agent/
    harness.ts                  # Session lifecycle + HITL gate
    loops/supportLoop.ts        # Intent routing to sub-agents
    checkers/policyChecker.ts   # Deterministic policy verifier
    tools/                      # Shopify/Stripe tool adapters
    subagents/                  # Logistics/refund/dispute agents
    auditLog.ts                 # Audit trail
```

## Quality / CI

GitHub Actions CI (`.github/workflows/ci.yml`) runs on push/PR to `main`/`master`:

- `npm ci`
- `npm run lint`
- `npm run build` (typecheck included)
- encoding/hygiene sanity check (required files, UTF-8/no BOM/no NUL/no `U+FFFD`, LF endings for tracked text files)

## Notes

- This is a deterministic demo (no external LLM API calls required).
- Domain logic and agent/spec contracts are preserved; this Phase-2 upgrade focuses on hygiene, documentation, screenshots, and CI.

## License

MIT - see [LICENSE](./LICENSE).
