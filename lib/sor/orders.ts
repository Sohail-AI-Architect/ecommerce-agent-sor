/**
 * System of Record (SOR) — Orders layer.
 *
 * Realistic mock Shopify order data and database lookup functions, designed
 * for international client-grade testing. Fixture dates are computed
 * relative to `Date.now()` so policy scenarios (return windows, delivery
 * age) stay deterministic no matter when the suite runs.
 *
 * In production these would call the Shopify Admin API or a real database;
 * the agent layer depends only on this interface, never on Shopify directly.
 */

import type { Order } from "@/types/agent";

/** Carrier tracking record returned by fulfillment providers. */
export interface TrackingInfo {
  carrier: string;
  trackingNumber: string;
  status: string;
  trackingUrl: string;
  estimatedDelivery?: string; // ISO 8601 — present while in transit
  lastUpdated: string; // ISO 8601
}

/** ISO timestamp `n` days in the past (deterministic test helper). */
function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString();
}

/** ISO timestamp `n` days in the future (deterministic test helper). */
function daysFromNow(n: number): string {
  return new Date(Date.now() + n * 86_400_000).toISOString();
}

/**
 * Mock order store standing in for Shopify / database records.
 *
 * Scenario matrix:
 *  - ORD-1001: delivered 5 days ago, $120.00 → eligible for instant return/refund.
 *  - ORD-1002: delivered 45 days ago, $450.00 → ineligible (exceeds 30-day window).
 *  - ORD-1003: in transit, $299.00, TRK-998877 → active tracking query scenario.
 */
const MOCK_ORDERS: Order[] = [
  {
    id: "ORD-1001",
    customerId: "cust_001",
    amount: 120.0,
    status: "delivered",
    items: [
      { sku: "SKU-EARBUDS-PRO", name: "Pro Wireless Earbuds", quantity: 1, unitPrice: 89.0 },
      { sku: "SKU-CASE-EARBUDS", name: "Earbuds Silicone Case", quantity: 2, unitPrice: 15.5 },
    ],
    purchaseDate: daysAgo(12),
    deliveredAt: daysAgo(5),
    returnWindowDays: 30,
  },
  {
    id: "ORD-1002",
    customerId: "cust_002",
    amount: 450.0,
    status: "delivered",
    items: [
      {
        sku: "SKU-MONITOR-27",
        name: '27" 4K IPS Monitor',
        quantity: 1,
        unitPrice: 379.0,
      },
      {
        sku: "SKU-DESIGN-BUNDLE",
        name: "Icon Design Asset Bundle (Digital Download)",
        quantity: 1,
        unitPrice: 71.0,
        isDigital: true,
      },
    ],
    purchaseDate: daysAgo(52),
    deliveredAt: daysAgo(45),
    returnWindowDays: 30,
  },
  {
    id: "ORD-1003",
    customerId: "cust_003",
    amount: 299.0,
    status: "shipped",
    items: [
      { sku: "SKU-ROBOT-VAC", name: "Robot Vacuum Cleaner S8", quantity: 1, unitPrice: 279.0 },
      { sku: "SKU-FILTER-PACK", name: "Replacement Filter Pack", quantity: 1, unitPrice: 20.0 },
    ],
    purchaseDate: daysAgo(3),
    returnWindowDays: 30,
  },
];

const TRACKING_RECORDS: Record<string, TrackingInfo> = {
  "ORD-1001": {
    carrier: "GlobalPost Express",
    trackingNumber: "TRK-112233",
    status: "delivered",
    trackingUrl: "https://tracking.globalpost.example/TRK-112233",
    lastUpdated: daysAgo(5),
  },
  "ORD-1002": {
    carrier: "GlobalPost Express",
    trackingNumber: "TRK-556677",
    status: "delivered",
    trackingUrl: "https://tracking.globalpost.example/TRK-556677",
    lastUpdated: daysAgo(45),
  },
  "ORD-1003": {
    carrier: "Meridian Logistics",
    trackingNumber: "TRK-998877",
    status: "in_transit",
    trackingUrl: "https://tracking.meridian.example/TRK-998877",
    estimatedDelivery: daysFromNow(4),
    lastUpdated: daysAgo(1),
  },
};

/** Fetch an order by its ID from the System of Record. */
export async function getOrderById(orderId: string): Promise<Order | null> {
  // TODO: replace with real Shopify Admin API / database query.
  return MOCK_ORDERS.find((order) => order.id === orderId) ?? null;
}

/** Fetch all orders belonging to a customer. */
export async function getOrdersByCustomerId(customerId: string): Promise<Order[]> {
  // TODO: replace with real Shopify Admin API / database query.
  return MOCK_ORDERS.filter((order) => order.customerId === customerId);
}

/** Retrieve carrier tracking information for an order. */
export async function getTrackingInfo(orderId: string): Promise<TrackingInfo | null> {
  // TODO: replace with real fulfillment/tracking provider lookup.
  return TRACKING_RECORDS[orderId] ?? null;
}
