/**
 * Logistics Sub-Agent — tracking & delivery queries.
 *
 * Specialized sub-agent scoped to read-only logistics intents. It may only
 * use the SOR-backed `get_order` and `get_tracking` Shopify tools; it can
 * never mutate orders or money, so it requires no policy audit.
 */

import type { AgentState } from "@/types/agent";
import { getOrder, getTracking } from "@/lib/agent/tools/shopifyTools";
import type { SubAgentResult } from "@/lib/agent/subagents/types";

/**
 * Tool call: get_order (SOR-backed). Resolves shared order context for
 * logistics queries; also reused by the routing loop before hand-off.
 */
export function resolveOrder(orderId: string) {
  return getOrder({ orderId });
}

/**
 * Handle a tracking/delivery query for a known order ID.
 * Read-only flow: SOR order lookup plus carrier tracking tool.
 */
export async function runLogisticsSubAgent(
  state: AgentState,
  orderId: string
): Promise<SubAgentResult> {
  // Tool call: get_tracking (SOR-backed).
  const tracking = await getTracking({ orderId });
  const context = { orderId };

  if (!tracking) {
    return {
      state: { ...state, currentStep: "closed" },
      reply: `Order ${orderId} exists, but no tracking information is available yet.`,
      outcome: "tracking",
      context,
    };
  }

  const etaLine = tracking.estimatedDelivery
    ? ` Estimated delivery: ${new Date(tracking.estimatedDelivery).toDateString()}.`
    : "";

  return {
    state: { ...state, currentStep: "closed" },
    reply:
      `Order ${orderId} is currently "${tracking.status}" with ${tracking.carrier} ` +
      `(tracking ${tracking.trackingNumber}).${etaLine} Track it here: ${tracking.trackingUrl}`,
    outcome: "tracking",
    context,
  };
}
