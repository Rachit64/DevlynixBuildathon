"use client";

import { useEffect, useState } from "react";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";

import type { Severity } from "@/lib/types";
import { SEVERITY_ORDER } from "@/lib/types";

/**
 * Severity breakdown donut. Pure-derived from `risk.counts` — no scanner, API,
 * or scoring change. Recharts needs concrete color values (not CSS vars), so we
 * resolve the `--color-sev-*` tokens off the document on mount, keeping the
 * single source of truth in app/globals.css.
 */

const SEV_VAR: Record<Severity, string> = {
  critical: "--color-sev-critical",
  high: "--color-sev-high",
  medium: "--color-sev-medium",
  low: "--color-sev-low",
  info: "--color-sev-info",
};

const SEV_LABEL: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Info",
};

/** Fallback hexes mirror the @theme tokens, used before CSS vars resolve. */
const SEV_FALLBACK: Record<Severity, string> = {
  critical: "#dc2626",
  high: "#ea580c",
  medium: "#ca8a04",
  low: "#16a34a",
  info: "#64748b",
};

interface SliceDatum {
  severity: Severity;
  label: string;
  value: number;
  color: string;
}

export function SeverityPieChart({
  counts,
}: {
  counts: Record<Severity, number>;
}) {
  // Resolve token values once on the client; fall back to literal hexes during
  // the first paint / SSR mismatch window.
  const [resolved, setResolved] = useState<Record<Severity, string>>(SEV_FALLBACK);

  useEffect(() => {
    const root = getComputedStyle(document.documentElement);
    const next = {} as Record<Severity, string>;
    for (const sev of SEVERITY_ORDER) {
      const v = root.getPropertyValue(SEV_VAR[sev]).trim();
      next[sev] = v || SEV_FALLBACK[sev];
    }
    setResolved(next);
  }, []);

  const data: SliceDatum[] = SEVERITY_ORDER.filter((sev) => counts[sev] > 0).map(
    (sev) => ({
      severity: sev,
      label: SEV_LABEL[sev],
      value: counts[sev],
      color: resolved[sev],
    }),
  );

  const total = data.reduce((sum, d) => sum + d.value, 0);

  return (
    <section className="glass-card card-rise p-6">
      <header className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--color-text)]">
          Findings by Severity
        </h3>
        <span className="rounded-md bg-[var(--color-surface-2)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
          {total} total
        </span>
      </header>

      {total === 0 ? (
        <div
          className="flex h-44 items-center justify-center rounded-lg border p-5 text-center text-sm"
          style={{
            borderColor: "color-mix(in srgb, var(--color-forest) 35%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--color-forest) 8%, transparent)",
            color: "var(--color-forest-bright)",
          }}
        >
          No findings — nothing to chart.
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="relative h-44 w-full max-w-[12rem]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="label"
                  innerRadius="62%"
                  outerRadius="92%"
                  paddingAngle={2}
                  stroke="var(--color-bg)"
                  strokeWidth={2}
                  startAngle={90}
                  endAngle={-270}
                  isAnimationActive
                  animationDuration={700}
                >
                  {data.map((d) => (
                    <Cell key={d.severity} fill={d.color} />
                  ))}
                </Pie>
                <Tooltip
                  cursor={false}
                  contentStyle={{
                    backgroundColor: "var(--color-surface)",
                    border: "1px solid var(--color-border)",
                    borderRadius: "0.625rem",
                    boxShadow: "0 8px 24px -12px color-mix(in srgb, var(--color-forest) 40%, transparent)",
                    fontSize: "0.75rem",
                    color: "var(--color-text)",
                  }}
                  itemStyle={{ color: "var(--color-text)" }}
                  labelStyle={{ color: "var(--color-muted)" }}
                />
              </PieChart>
            </ResponsiveContainer>
            {/* Center total label */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-semibold text-[var(--color-text)]">
                {total}
              </span>
              <span className="text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
                findings
              </span>
            </div>
          </div>

          {/* Legend */}
          <ul className="flex w-full flex-1 flex-col gap-2">
            {data.map((d) => (
              <li
                key={d.severity}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: d.color }}
                    aria-hidden
                  />
                  <span className="text-[var(--color-muted)]">{d.label}</span>
                </span>
                <span className="font-medium text-[var(--color-text)]">
                  {d.value}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
