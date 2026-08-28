/**
 * Shopify Tools — tool definitions exposed to the agent for reading
 * order data from the System of Record. Each tool has a name/description
 * contract the LLM can call, backed by a deterministic implementation
 * in lib/sor.
 */

import type { Order } from "@/types/agent";
import { getOrderById, getOrdersByCustomerId, getTrackingInfo } from "@/lib/sor/orders";

export interface GetOrderInput {
  orderId: string;
}

export interface GetCustomerOrdersInput {
  customerId: string;
}

export type GetTrackingInput = GetOrderInput;

/** Tool: fetch a single order by ID. */
export async function getOrder(input: GetOrderInput): Promise<Order | null> {
  return getOrderById(input.orderId);
}

/** Tool: list all orders for a customer. */
export async function getCustomerOrders(
  input: GetCustomerOrdersInput
): Promise<Order[]> {
  return getOrdersByCustomerId(input.customerId);
}

/** Tool: fetch carrier tracking info for an order. */
export async function getTracking(input: GetTrackingInput) {
  return getTrackingInfo(input.orderId);
}

/** Registry of Shopify tools available to the agent loop. */
export const shopifyTools = [
  {
    name: "get_order",
    description: "Fetch an order from the System of Record by its ID.",
    execute: getOrder,
  },
  {
    name: "get_customer_orders",
    description: "List all orders belonging to a customer.",
    execute: getCustomerOrders,
  },
  {
    name: "get_tracking",
    description: "Fetch carrier tracking information for an order.",
    execute: getTracking,
  },
] as const;
