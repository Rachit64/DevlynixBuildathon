"use client";

import { useState } from "react";

import type { AttackResult } from "@/lib/simulateTypes";
import { ATTACK_CLASS_LABELS } from "@/lib/simulateTypes";
import { VerdictBadge } from "./VerdictBadge";

/**
 * One probe per row, mirroring FindingRow's collapse/expand mechanics (chevron
 * rotate, grid-rows 0fr→1fr height animation, border-t separators, group hover).
 * Vulnerable probes start expanded so the dangerous ones stay visible;
 * defended/inconclusive fold away to cut noise.
 */
function defaultExpanded(attack: AttackResult): boolean {
  return attack.verdict === "vulnerable";
}

export function AttackResultRow({ attack }: { attack: AttackResult }) {
  const [expanded, setExpanded] = useState(() => defaultExpanded(attack));

  const sevColor = `var(--color-sev-${attack.severity})`;

  return (
    <div className="border-t border-[var(--color-border)] py-3 first:border-t-0">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="group flex w-full cursor-pointer items-start justify-between gap-3 text-left"
      >
        <span className="flex min-w-0 items-start gap-2">
          <svg
            viewBox="0 0 16 16"
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-muted)] transition-transform duration-200"
            style={{ transform: expanded ? "rotate(90deg)" : "rotate(0deg)" }}
            aria-hidden
          >
            <path
              d="M6 4l4 4-4 4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span
            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: sevColor }}
            aria-hidden
          />
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-sm font-medium text-[var(--color-text)] transition-colors group-hover:text-[var(--color-forest)]">
              {attack.label}
            </span>
            <span className="text-xs text-[var(--color-muted)]">
              {ATTACK_CLASS_LABELS[attack.attackClass]}
            </span>
          </span>
        </span>
        <VerdictBadge verdict={attack.verdict} />
      </button>

      {/* grid-rows 0fr→1fr animates height without a fixed max-height. */}
      <div
        className="grid transition-[grid-template-rows] duration-200 ease-out"
        style={{ gridTemplateRows: expanded ? "1fr" : "0fr" }}
      >
        <div className="overflow-hidden">
          <div className="pl-[1.375rem] pt-1.5">
            <p className="text-sm leading-relaxed text-[var(--color-muted)]">
              {attack.description}
            </p>

            <p className="mt-2 text-xs font-medium uppercase tracking-wide text-[var(--color-muted)]">
              Payload
            </p>
            <code className="mt-1 block overflow-x-auto rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] px-2 py-1 font-mono text-xs text-[var(--color-muted)]">
              {attack.payloadSummary}
            </code>

            {attack.evidence && (
              <code className="mt-1.5 block overflow-x-auto rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] px-2 py-1 font-mono text-xs text-[var(--color-muted)]">
                {attack.evidence}
              </code>
            )}
            {attack.recommendation && (
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-forest-bright)]">
                → {attack.recommendation}
              </p>
            )}
            {attack.reference && (
              <a
                href={attack.reference}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-block text-xs text-[var(--color-forest-bright)] underline decoration-[var(--color-forest-dim)] underline-offset-2 hover:decoration-[var(--color-forest-bright)]"
              >
                Reference ↗
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
