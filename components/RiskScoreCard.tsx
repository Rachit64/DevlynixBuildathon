import type { RiskScore, Severity } from "@/lib/types";
import { SEVERITY_ORDER } from "@/lib/types";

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
}

export function RiskScoreCard({ risk, target, scannedAt }: RiskScoreCardProps) {
  const gradeColor = GRADE_COLOR[risk.grade];
  return (
    <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 md:col-span-2">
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

        <div className="flex items-center gap-5">
          <div
            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl text-4xl font-bold"
            style={{
              color: gradeColor,
              backgroundColor: `color-mix(in srgb, ${gradeColor} 12%, transparent)`,
              border: `1px solid color-mix(in srgb, ${gradeColor} 28%, transparent)`,
            }}
          >
            {risk.grade}
          </div>
          <div>
            <p className="text-3xl font-semibold text-[var(--color-text)]">
              {risk.score}
              <span className="text-base font-normal text-[var(--color-muted)]">/100</span>
            </p>
            <p className="text-xs text-[var(--color-muted)]">Safety score</p>
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        {SEVERITY_ORDER.map((sev) => (
          <div
            key={sev}
            className="flex items-center gap-2 rounded-lg bg-[var(--color-surface-2)] px-3 py-1.5"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: SEV_COLOR[sev] }}
              aria-hidden
            />
            <span className="text-sm font-medium text-[var(--color-text)]">
              {risk.counts[sev]}
            </span>
            <span className="text-xs capitalize text-[var(--color-muted)]">{sev}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
