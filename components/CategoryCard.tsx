import type { Category, Finding } from "@/lib/types";
import { CATEGORY_LABELS } from "@/lib/types";
import { sortBySeverity } from "@/lib/riskScore";
import { FindingRow } from "./FindingRow";

interface CategoryCardProps {
  category: Category;
  findings: Finding[];
  /** Span two columns in the bento grid for denser categories. */
  wide?: boolean;
}

export function CategoryCard({ category, findings, wide }: CategoryCardProps) {
  const sorted = sortBySeverity(findings);
  const actionable = findings.filter((f) => f.severity !== "info").length;

  return (
    <section
      className={`rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 ${
        wide ? "md:col-span-2" : ""
      }`}
    >
      <header className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold tracking-wide text-[var(--color-text)] uppercase">
          {CATEGORY_LABELS[category]}
        </h3>
        <span className="rounded-md bg-[var(--color-surface-2)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
          {actionable} {actionable === 1 ? "issue" : "issues"}
        </span>
      </header>
      {sorted.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">No findings.</p>
      ) : (
        <div>
          {sorted.map((f) => (
            <FindingRow key={f.id} finding={f} />
          ))}
        </div>
      )}
    </section>
  );
}
