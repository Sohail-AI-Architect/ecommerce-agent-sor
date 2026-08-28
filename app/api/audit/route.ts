/**
 * GET /api/audit — governance feed for the Store Owner Dashboard.
 *
 * Returns headline metrics, pending HITL approvals ($300+ gate), and the
 * newest-first audit trail. Polled by the dashboard for near-real-time
 * updates. TODO: add auth (merchant-only) before production.
 */

import { NextResponse } from "next/server";
import {
  getMetrics,
  getPendingApprovals,
  getTrail,
} from "@/lib/agent/auditLog";

// The feed reflects live in-memory state; never cache or prerender it.
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json(
      {
        metrics: getMetrics(),
        pendingApprovals: getPendingApprovals(),
        trail: getTrail(),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[/api/audit] Failed to build governance feed:", error);
    return NextResponse.json(
      { error: "Internal server error while building the audit feed." },
      { status: 500 }
    );
  }
}
