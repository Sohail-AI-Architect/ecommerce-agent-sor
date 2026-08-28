/**
 * POST /api/agent — E-Commerce Agent turn endpoint.
 *
 * Request:  { message: string, sessionId?: string, customerId?: string }
 * Response: { reply: string, session: AgentState, audit?: AuditCheckResult }
 *
 * Status codes:
 *  - 200: turn executed successfully
 *  - 400: malformed JSON body or invalid fields
 *  - 500: unexpected server error during execution
 */

import { NextResponse } from "next/server";
import type { AgentState, AuditCheckResult } from "@/types/agent";
import { recordPendingApproval, recordTurn } from "@/lib/agent/auditLog";
import { executeTurn, getOrCreateSession } from "@/lib/agent/harness";

interface AgentRequestBody {
  message?: unknown;
  sessionId?: unknown;
  customerId?: unknown;
}

interface AgentSuccessResponse {
  reply: string;
  session: AgentState;
  audit?: AuditCheckResult;
  outcome?: string;
}

export async function POST(request: Request): Promise<NextResponse<AgentSuccessResponse | { error: string }>> {
  // --- Parse & validate request body (400 on failure) ---
  let body: AgentRequestBody;
  try {
    body = (await request.json()) as AgentRequestBody;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (typeof body.message !== "string" || body.message.trim().length === 0) {
    return NextResponse.json(
      { error: "Field 'message' is required and must be a non-empty string." },
      { status: 400 }
    );
  }

  if (body.sessionId !== undefined && typeof body.sessionId !== "string") {
    return NextResponse.json(
      { error: "Field 'sessionId' must be a string when provided." },
      { status: 400 }
    );
  }

  if (body.customerId !== undefined && typeof body.customerId !== "string") {
    return NextResponse.json(
      { error: "Field 'customerId' must be a string when provided." },
      { status: 400 }
    );
  }

  try {
    // TODO: verify body.customerId owns the referenced orders (SOR check).

    // Initialize/retrieve the agent session via the harness.
    const session = await getOrCreateSession(body.sessionId);

    // Execute one support-loop turn.
    const message = body.message.trim();
    const result = await executeTurn(session, message);

    // Record the turn into the governance audit log.
    recordTurn(
      result.state.sessionId,
      message,
      result.reply,
      result.outcome,
      result.context,
      result.audit?.ruleViolations ?? [],
      result.audit ? result.audit.confidenceScore : null
    );
    if (result.outcome === "hitl_escalated" && result.context.orderId) {
      recordPendingApproval(
        result.state.sessionId,
        result.context.orderId,
        result.context.amount ?? 0,
        result.audit?.ruleViolations.map((v) => v.description).join(" ") ??
          "Automatic processing failed; manual review required."
      );
    }

    const response: AgentSuccessResponse = {
      reply: result.reply,
      session: result.state,
      outcome: result.outcome,
    };
    if (result.audit) {
      response.audit = result.audit; // present only when a policy check ran
    }

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("[/api/agent] Turn execution failed:", error);
    return NextResponse.json(
      { error: "Internal server error while processing the agent turn." },
      { status: 500 }
    );
  }
}
