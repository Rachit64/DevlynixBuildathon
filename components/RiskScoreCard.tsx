"use client";

import dynamic from "next/dynamic";

import type { RiskScore, Severity } from "@/lib/types";
import { SEVERITY_ORDER } from "@/lib/types";
import { TreeFallback } from "./tree/TreeFallback";
import { TreeErrorBoundary } from "./tree/TreeErrorBoundary";

// R3F is client-only; load the 3D tree without SSR, falling back to the
// static grade box while it hydrates or if WebGL is unavailable.
const HealthTree = dynamic(() => import("./tree/HealthTree"), {
  ssr: false,
  loading: () => null,
});

const GRADE_COLOR: Record<string, string> = {
  A: "var(--color-sev-low)",
  B: "var(--color-forest-bright)",
  C: "var(--color-sev-medium)",
  D: "var(--color-sev-high)",
  F: "var(--color-sev-critical)",
};

const SEV_COLOR: Record<Severity, string> = {
  critical: "var(--color-sev-critical)",
  high: "var(--color-sev-high)",
  medium: "var(--color-sev-medium)",
  low: "var(--color-sev-low)",
  info: "var(--color-sev-info)",
};

interface RiskScoreCardProps {
  risk: RiskScore;
  target: string;
  scannedAt: string;
  /** Severities currently active as filters (empty = show all). */
  activeSeverities: Set<Severity>;
  /** Toggle a severity in the filter. */
  onToggleSeverity: (severity: Severity) => void;
}

export function RiskScoreCard({
  risk,
  target,
  scannedAt,
  activeSeverities,
  onToggleSeverity,
}: RiskScoreCardProps) {
  const gradeColor = GRADE_COLOR[risk.grade];
  return (
    <section className="glass-card card-rise p-6 md:col-span-2 xl:col-span-2">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wide text-[var(--color-muted)]">
            Scan target
          </p>
          <p className="mt-1 truncate font-mono text-sm text-[var(--color-text)]">
            {target}
          </p>
          <p className="mt-2 text-xs text-[var(--color-muted)]">
            {new Date(scannedAt).toLocaleString()}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <span
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-2xl font-bold"
            style={{
              color: gradeColor,
              backgroundColor: `color-mix(in srgb, ${gradeColor} 12%, transparent)`,
              border: `1px solid color-mix(in srgb, ${gradeColor} 28%, transparent)`,
            }}
          >
            {risk.grade}
          </span>
          <div>
            <p className="text-3xl font-semibold text-[var(--color-text)]">
              {risk.score}
              <span className="text-base font-normal text-[var(--color-muted)]">/100</span>
            </p>
            <p className="text-xs text-[var(--color-muted)]">Safety score</p>
          </div>
        </div>
      </div>

      {/* The health tree — lush & blooming at high scores, bare & withered at low. */}
      <div className="mt-4 h-52 w-full sm:h-64" aria-hidden>
        <TreeErrorBoundary fallback={<TreeFallback grade={risk.grade} />}>
          <HealthTree score={risk.score} target={target} />
        </TreeErrorBoundary>
      </div>

      {/* Clickable severity pills double as report filters. */}
      <div className="mt-4 flex flex-wrap gap-3">
        {SEVERITY_ORDER.map((sev) => {
          const count = risk.counts[sev];
          const active = activeSeverities.has(sev);
          const color = SEV_COLOR[sev];
          return (
            <button
              key={sev}
              type="button"
              onClick={() => onToggleSeverity(sev)}
              disabled={count === 0}
              aria-pressed={active}
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0 motion-reduce:transition-colors motion-reduce:hover:translate-y-0"
              style={{
                backgroundColor: active
                  ? `color-mix(in srgb, ${color} 16%, transparent)`
                  : "var(--color-surface-2)",
                border: active
                  ? `1px solid color-mix(in srgb, ${color} 45%, transparent)`
                  : "1px solid transparent",
              }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: color }}
                aria-hidden
              />
              <span className="text-sm font-medium text-[var(--color-text)]">
                {count}
              </span>
              <span className="text-xs capitalize text-[var(--color-muted)]">{sev}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
