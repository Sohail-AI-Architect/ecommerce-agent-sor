"use client";

/**
 * Customer Support Portal — AI chat interface for the E-Commerce Agent.
 * Calls POST /api/agent and renders deterministic policy audit badges
 * under every agent response.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BadgeDollarSign,
  Bot,
  Gauge,
  PackageSearch,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
  Send,
  User,
  UserCog,
} from "lucide-react";
import type { AuditCheckResult } from "@/types/agent";
import { cn } from "@/lib/utils";

type TurnOutcome =
  | "refund_processed"
  | "hitl_escalated"
  | "policy_violation"
  | "tracking"
  | "general";

interface ChatMessage {
  id: string;
  role: "user" | "agent";
  text: string;
  at: string;
  audit?: AuditCheckResult;
  outcome?: TurnOutcome;
}

const QUICK_ACTIONS = [
  { label: "Track ORD-1003", message: "Where is my order ORD-1003?" },
  { label: "Refund ORD-1001 (Eligible)", message: "I want a refund for ORD-1001" },
  {
    label: "Refund ORD-1002 (45-Day Violation)",
    message: "I want a refund for ORD-1002",
  },
];

const WELCOME: ChatMessage = {
  id: "welcome",
  role: "agent",
  text:
    "Hi! I'm your support assistant. I can track orders or help with refunds. " +
    "Try one of the quick actions above, or ask me about an order ID.",
  at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
};

let messageId = 0;
function nextMessageId(): string {
  messageId += 1;
  return `msg-${messageId}`;
}

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const sessionIdRef = useRef<string>("");

  if (!sessionIdRef.current && typeof window !== "undefined") {
    sessionIdRef.current = crypto.randomUUID();
  }

  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isTyping]);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isTyping) return;

      setInput("");
      setMessages((prev) => [
        ...prev,
        {
          id: nextMessageId(),
          role: "user",
          text: trimmed,
          at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
      setIsTyping(true);

      try {
        const res = await fetch("/api/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            sessionId: sessionIdRef.current || undefined,
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          session?: { sessionId?: string };
          audit?: AuditCheckResult;
          outcome?: TurnOutcome;
          error?: string;
        };

        if (data.session?.sessionId) {
          sessionIdRef.current = data.session.sessionId;
        }

        setMessages((prev) => [
          ...prev,
          {
            id: nextMessageId(),
            role: "agent",
            text: data.reply ?? data.error ?? "Something went wrong. Please try again.",
            at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            audit: data.audit,
            outcome: data.outcome,
          },
        ]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: nextMessageId(),
            role: "agent",
            text: "Network error — please check your connection and try again.",
            at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
      } finally {
        setIsTyping(false);
      }
    },
    [isTyping]
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 sm:px-6">
      {/* Quick test action chips */}
      <div className="flex flex-wrap items-center gap-2 py-3 sm:py-4">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
          Quick tests
        </span>
        {QUICK_ACTIONS.map(({ label, message }) => (
          <button
            key={label}
            type="button"
            onClick={() => void sendMessage(message)}
            disabled={isTyping}
            className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {label.startsWith("Track") ? (
              <PackageSearch className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <RefreshCcw className="h-3.5 w-3.5" aria-hidden />
            )}
            {label}
          </button>
        ))}
      </div>

      {/* Conversation */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}
          {isTyping && <TypingIndicator />}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form
          className="flex items-center gap-2 border-t border-slate-200 bg-white p-3 sm:p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void sendMessage(input);
          }}
        >
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder='Ask e.g. "Where is my order ORD-1003?"'
            aria-label="Message"
            className="h-10 flex-1 rounded-xl border border-slate-300 px-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
          <button
            type="submit"
            disabled={!input.trim() || isTyping}
            aria-label="Send message"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-4 w-4" aria-hidden />
          </button>
        </form>
      </div>
    </div>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  return (
    <div className={cn("flex items-start gap-2.5", isUser && "flex-row-reverse")}>
      <Avatar isUser={isUser} />
      <div className={cn("max-w-[85%] sm:max-w-[75%]", isUser && "items-end")}>
        <div
          className={cn(
            "rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm",
            isUser
              ? "rounded-tr-sm bg-indigo-600 text-white"
              : "rounded-tl-sm border border-slate-200 bg-slate-50 text-slate-800"
          )}
        >
          {message.text}
        </div>
        <div
          className={cn(
            "mt-1 flex flex-wrap items-center gap-1.5",
            isUser ? "justify-end" : "justify-start"
          )}
        >
          <span className="text-[11px] text-slate-400">{message.at}</span>
          {!isUser && <AuditBadges message={message} />}
        </div>
      </div>
    </div>
  );
}

function Avatar({ isUser }: { isUser: boolean }) {
  return (
    <span
      className={cn(
        "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
        isUser ? "bg-slate-200 text-slate-600" : "bg-indigo-600 text-white"
      )}
      aria-hidden
    >
      {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
    </span>
  );
}

/** Deterministic policy badges rendered under agent responses. */
function AuditBadges({ message }: { message: ChatMessage }) {
  const { audit, outcome } = message;
  if (!audit) return null;

  return (
    <span className="flex flex-wrap gap-1.5">
      {audit.isEligible ? (
        <Badge icon={ShieldCheck} tone="emerald" label="Policy Passed" />
      ) : (
        audit.ruleViolations.map((violation) => (
          <Badge
            key={violation.ruleId}
            icon={ShieldAlert}
            tone="rose"
            label={`${violation.ruleId} Violation`}
          />
        ))
      )}

      {audit.requiresHumanApproval && (
        <Badge icon={UserCog} tone="amber" label="HITL Triggered · $300+ Review" />
      )}

      {outcome === "refund_processed" && (
        <Badge icon={BadgeDollarSign} tone="emerald" label="Refund Processed" />
      )}
      {outcome === "hitl_escalated" && !audit.requiresHumanApproval && (
        <Badge icon={UserCog} tone="amber" label="Escalated to Human" />
      )}

      <Badge
        icon={Gauge}
        tone="slate"
        label={`Confidence ${Math.round(audit.confidenceScore * 100)}%`}
      />
    </span>
  );
}

function Badge({
  icon: Icon,
  label,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  tone: "emerald" | "rose" | "amber" | "slate";
}) {
  const tones: Record<typeof tone, string> = {
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    rose: "bg-rose-50 text-rose-700 border-rose-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    slate: "bg-slate-50 text-slate-500 border-slate-200",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        tones[tone]
      )}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {label}
    </span>
  );
}

function TypingIndicator() {
  return (
    <div className="flex items-start gap-2.5">
      <span
        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white"
        aria-hidden
      >
        <Bot className="h-4 w-4" />
      </span>
      <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 px-4 py-3 shadow-sm">
        <span className="flex items-center gap-1" role="status" aria-label="Agent is typing">
          {[0, 150, 300].map((delay) => (
            <span
              key={delay}
              className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
        </span>
      </div>
    </div>
  );
}
