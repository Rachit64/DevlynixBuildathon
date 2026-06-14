"use client";

import { useState } from "react";

import type { Finding } from "@/lib/types";
import { SeverityBadge } from "./SeverityBadge";

/**
 * Findings collapse to a one-line header (title + severity) and expand to reveal
 * description, fix, evidence, and reference. Serious findings (medium and above)
 * start expanded so they stay visible; info/low fold away to cut noise.
 */
function defaultExpanded(finding: Finding): boolean {
  return finding.severity !== "info" && finding.severity !== "low";
}

export function FindingRow({ finding }: { finding: Finding }) {
  const [expanded, setExpanded] = useState(() => defaultExpanded(finding));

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
          <span className="text-sm font-medium text-[var(--color-text)] transition-colors group-hover:text-[var(--color-forest)]">
            {finding.title}
          </span>
        </span>
        <SeverityBadge severity={finding.severity} />
      </button>

      {/* grid-rows 0fr→1fr animates height without a fixed max-height. */}
      <div
        className="grid transition-[grid-template-rows] duration-200 ease-out"
        style={{ gridTemplateRows: expanded ? "1fr" : "0fr" }}
      >
        <div className="overflow-hidden">
          <div className="pl-[1.375rem] pt-1.5">
            <p className="text-sm leading-relaxed text-[var(--color-muted)]">
              {finding.description}
            </p>
            {finding.recommendation && (
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-forest-bright)]">
                → {finding.recommendation}
              </p>
            )}
            {finding.evidence && (
              <code className="mt-1.5 block overflow-x-auto rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] px-2 py-1 font-mono text-xs text-[var(--color-muted)]">
                {finding.evidence}
              </code>
            )}
            {finding.reference && (
              <a
                href={finding.reference}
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
