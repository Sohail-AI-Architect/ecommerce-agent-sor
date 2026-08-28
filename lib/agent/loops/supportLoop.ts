/**
 * Support Loop — the agent's reasoning & routing loop.
 *
 * This module is now a thin intent router: it classifies the user message
 * (logistics vs. refund) and delegates all domain logic to specialized
 * Sub-Agents in lib/agent/subagents. It performs no tool calls or policy
 * decisions itself. Swap the pattern-based router for an LLM tool-calling
 * client later; the sub-agent contracts stay identical.
 *
 * Routing:
 *  - "Where is my order ORD-1003?" → Logistics Sub-Agent (get_order + get_tracking).
 *  - "I want a refund for ORD-1001" → Refund Sub-Agent (RET-30D passes → refund).
 *  - "I want a refund for ORD-1002" → Refund Sub-Agent (RET-30D fails → refusal).
 *  - High-value refunds ($300+, ESC-300) → Dispute Sub-Agent via hand-off
 *    inside the Refund Sub-Agent.
 */

import type { AgentState } from "@/types/agent";
import { getOrder } from "@/lib/agent/tools/shopifyTools";
import { runLogisticsSubAgent } from "@/lib/agent/subagents/logisticsAgent";
import { runRefundSubAgent } from "@/lib/agent/subagents/refundAgent";
import type { SubAgentResult } from "@/lib/agent/subagents/types";

export type SupportLoopResult = SubAgentResult;

const ORDER_ID_PATTERN = /\bORD-\d+\b/i;

const TRACKING_INTENT_PATTERN =
  /\b(where|track|tracking|status|shipping|shipment|delivery|delivered)\b/i;
const REFUND_INTENT_PATTERN = /\b(refund|return it|money back|chargeback|dispute)\b/i;

function detectOrderId(message: string): string | null {
  const match = ORDER_ID_PATTERN.exec(message);
  return match ? match[0].toUpperCase() : null;
}

/**
 * Run one support turn: classify intent, route to the matching Sub-Agent,
 * and produce a customer-facing reply. Policy enforcement happens inside
 * the sub-agents via the deterministic checker — never here.
 */
export async function runSupportLoop(
  state: AgentState,
  userMessage: string
): Promise<SupportLoopResult> {
  const orderId = detectOrderId(userMessage);

  if (!orderId) {
    return {
      state: { ...state, currentStep: "collecting_evidence" },
      reply:
        "I can help with order tracking and refunds. Could you share your order ID (e.g. ORD-1001)?",
      outcome: "general",
      context: {},
    };
  }

  // Tool call: get_order (SOR-backed) to resolve shared order context.
  const order = await getOrder({ orderId });
  if (!order) {
    return {
      state: { ...state, currentStep: "closed" },
      reply: `I couldn't find an order with ID ${orderId}. Please double-check the number and try again.`,
      outcome: "general",
      context: { orderId },
    };
  }

  // Route to the matching Sub-Agent.
  if (REFUND_INTENT_PATTERN.test(userMessage)) {
    return runRefundSubAgent(state, order, userMessage);
  }

  // Tracking intent (or no specific intent) → Logistics Sub-Agent.
  if (TRACKING_INTENT_PATTERN.test(userMessage)) {
    return runLogisticsSubAgent(state, orderId);
  }

  // No specific intent detected: give a general order status summary.
  return runLogisticsSubAgent(state, orderId);
}
