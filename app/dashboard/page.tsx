"use client";

/**
 * Store Owner Governance Portal — headline automation metrics, the
 * Human-in-the-Loop approval queue for $300+ orders, and a near-real-time
 * audit trail fed by GET /api/audit (polled every 4 seconds).
 */

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BadgeDollarSign,
  CircleDot,
  Clock,
  History,
  ShieldAlert,
  UserCog,
} from "lucide-react";
import type { GovernanceMetrics, PendingApproval, AuditTrailEntry } from "@/lib/agent/auditLog";
import { cn } from "@/lib/utils";

interface GovernanceFeed {
  metrics: GovernanceMetrics;
  pendingApprovals: PendingApproval[];
  trail: AuditTrailEntry[];
}

const POLL_INTERVAL_MS = 4_000;

export default function DashboardPage() {
  const [feed, setFeed] = useState<GovernanceFeed | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function refresh() {
      try {
        const res = await fetch("/api/audit", { cache: "no-store", signal });
        if (!res.ok) throw new Error(`Request failed with status ${res.status}`);
        const data = (await res.json()) as GovernanceFeed;
        if (!signal.aborted) {
          setFeed(data);
          setError(null);
        }
      } catch {
        if (!signal.aborted) setError("Could not reach the audit service. Retrying…");
      }
    }

    void refresh();
    const interval = setInterval(refresh, POLL_INTERVAL_MS);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, []);

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
          Merchant Governance
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Deterministic policy oversight for every automated support decision.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          {error}
        </div>
      )}

      {/* Metrics header */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <MetricCard
          icon={BadgeDollarSign}
          tone="emerald"
          label="Total Automated Refunds"
          value={feed?.metrics.totalAutomatedRefunds ?? 0}
          hint="Processed end-to-end by the agent"
        />
        <MetricCard
          icon={UserCog}
          tone="amber"
          label="Escalated to Human (HITL)"
          value={feed?.metrics.escalatedToHuman ?? 0}
          hint="$300+ threshold and blocked refunds"
        />
        <MetricCard
          icon={ShieldAlert}
          tone="rose"
          label="Policy Violations Prevented"
          value={feed?.metrics.policyViolationsPrevented ?? 0}
          hint="Refunds stopped by deterministic rules"
        />
      </div>

      {/* Pending approvals (HITL gate) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <UserCog className="h-4 w-4 text-amber-600" aria-hidden />
            Pending Approvals · $300+ HITL Gate
          </h2>
          <span className="text-xs text-slate-400">
            {feed ? `${feed.pendingApprovals.length} awaiting review` : "…"}
          </span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium sm:px-6">Order</th>
                <th className="px-4 py-2.5 font-medium">Amount</th>
                <th className="px-4 py-2.5 font-medium">Reason</th>
                <th className="px-4 py-2.5 font-medium">Requested</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {feed && feed.pendingApprovals.length > 0 ? (
                feed.pendingApprovals.map((approval) => (
                  <tr key={approval.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900 sm:px-6">
                      {approval.orderId}
                      <span className="ml-2 font-sans text-[11px] text-slate-400">
                        {approval.id}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      ${approval.amount.toFixed(2)}
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-slate-600" title={approval.reason}>
                      {approval.reason}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      {formatTimestamp(approval.requestedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusChip tone="amber" icon={Clock} label="Pending Review" />
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-400 sm:px-6">
                    No approvals pending — the queue is clear.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Real-time audit trail */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <History className="h-4 w-4 text-indigo-600" aria-hidden />
            Real-Time Audit Trail
          </h2>
          <span className="flex items-center gap-1.5 text-xs text-slate-400">
            <CircleDot className="h-3 w-3 animate-pulse text-emerald-500" aria-hidden />
            Live · polling every {POLL_INTERVAL_MS / 1000}s
          </span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium sm:px-6">Time</th>
                <th className="px-4 py-2.5 font-medium">Session</th>
                <th className="px-4 py-2.5 font-medium">Outcome</th>
                <th className="px-4 py-2.5 font-medium">Order</th>
                <th className="px-4 py-2.5 font-medium">Policy Findings</th>
                <th className="px-4 py-2.5 font-medium">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {feed && feed.trail.length > 0 ? (
                feed.trail.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500 sm:px-6">
                      {formatTimestamp(entry.timestamp)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {shortSession(entry.sessionId)}
                    </td>
                    <td className="px-4 py-3">
                      <OutcomeChip outcome={entry.outcome} />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {entry.context.orderId ?? "—"}
                    </td>
                    <td className="max-w-sm px-4 py-3">
                      {entry.violations.length > 0 ? (
                        <span className="flex flex-wrap gap-1">
                          {entry.violations.map((violation) => (
                            <span
                              key={violation.ruleId}
                              title={violation.description}
                              className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700"
                            >
                              <ShieldAlert className="h-3 w-3" aria-hidden />
                              {violation.ruleId}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          All rules passed
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {entry.confidenceScore === null ? (
                        <span className="text-slate-300">—</span>
                      ) : (
                        <ConfidenceBar value={entry.confidenceScore} />
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-400 sm:px-6">
                    No turns recorded yet — start a conversation in the Customer View.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function MetricCard({
  icon: Icon,
  tone,
  label,
  value,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tone: "emerald" | "amber" | "rose";
  label: string;
  value: number;
  hint: string;
}) {
  const tones = {
    emerald: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    rose: "bg-rose-50 text-rose-600",
  } as const;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md sm:p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl", tones[tone])}>
          <Icon className="h-5 w-5" aria-hidden />
        </span>
      </div>
      <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-400">{hint}</p>
    </div>
  );
}

function StatusChip({
  tone,
  icon: Icon,
  label,
}: {
  tone: "amber" | "emerald" | "rose" | "slate";
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  const tones = {
    amber: "border-amber-200 bg-amber-50 text-amber-700",
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
    rose: "border-rose-200 bg-rose-50 text-rose-700",
    slate: "border-slate-200 bg-slate-50 text-slate-600",
  } as const;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium",
        tones[tone]
      )}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {label}
    </span>
  );
}

const OUTCOME_META: Record<
  AuditTrailEntry["outcome"],
  { label: string; tone: "emerald" | "amber" | "rose" | "slate"; icon: React.ComponentType<{ className?: string }> }
> = {
  refund_processed: { label: "Refund Processed", tone: "emerald", icon: BadgeDollarSign },
  hitl_escalated: { label: "HITL Escalated", tone: "amber", icon: UserCog },
  policy_violation: { label: "Violation Blocked", tone: "rose", icon: ShieldAlert },
  tracking: { label: "Tracking", tone: "slate", icon: History },
  general: { label: "General", tone: "slate", icon: History },
};

function OutcomeChip({ outcome }: { outcome: AuditTrailEntry["outcome"] }) {
  const meta = OUTCOME_META[outcome];
  return <StatusChip tone={meta.tone} icon={meta.icon} label={meta.label} />;
}

function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
        <span
          className={cn("block h-full rounded-full", pct >= 100 ? "bg-emerald-500" : "bg-amber-400")}
          style={{ width: `${Math.max(pct, 4)}%` }}
        />
      </span>
      <span className="tabular-nums text-xs text-slate-500">{pct}%</span>
    </span>
  );
}

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function shortSession(sessionId: string): string {
  return sessionId.slice(0, 8);
}
