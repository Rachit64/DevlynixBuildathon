import type { Finding } from "@/lib/types";
import { CATEGORY_LABELS } from "@/lib/types";
import { sortBySeverity } from "@/lib/riskScore";
import { SeverityBadge } from "./SeverityBadge";

/**
 * The "fix-this-first" master list. We drop info-level findings (nothing to do)
 * and rank what remains critical→low via the shared sortBySeverity helper, then
 * present it as a numbered, ordered remediation checklist. Pure-derived and
 * read-only — no scanner/contract changes.
 */
export function ActionPlan({ findings }: { findings: Finding[] }) {
  const actionable = sortBySeverity(findings.filter((f) => f.severity !== "info"));

  return (
    <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 md:col-span-2">
      <header className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold tracking-wide text-[var(--color-text)] uppercase">
          Action Plan
        </h3>
        <span className="rounded-md bg-[var(--color-surface-2)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
          {actionable.length} to fix
        </span>
      </header>

      {actionable.length === 0 ? (
        <div
          className="rounded-lg border p-5 text-sm"
          style={{
            borderColor: "color-mix(in srgb, var(--color-forest) 35%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--color-forest) 8%, transparent)",
            color: "var(--color-forest-bright)",
          }}
        >
          No action required — all checks passed. Nothing to remediate.
        </div>
      ) : (
        <ol className="space-y-3">
          {actionable.map((f, i) => (
            <li key={f.id} className="flex gap-3">
              <span
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--color-surface-2)] font-mono text-xs font-semibold text-[var(--color-muted)]"
                aria-hidden
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-[var(--color-text)]">
                    {f.title}
                  </span>
                  <SeverityBadge severity={f.severity} />
                  <span className="rounded bg-[var(--color-surface-2)] px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
                    {CATEGORY_LABELS[f.category]}
                  </span>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-[var(--color-muted)]">
                  {f.recommendation ?? f.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
