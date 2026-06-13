import type { Category, ScanResult } from "@/lib/types";
import { RiskScoreCard } from "./RiskScoreCard";
import { CategoryCard } from "./CategoryCard";

/** Categories shown for each scan type, in display order. */
const URL_CATEGORIES: Category[] = ["headers", "transport", "xss"];
const REPO_CATEGORIES: Category[] = ["dependencies"];

export function BentoGrid({ result }: { result: ScanResult }) {
  const categories = result.type === "repo" ? REPO_CATEGORIES : URL_CATEGORIES;

  const byCategory = (cat: Category) =>
    result.findings.filter((f) => f.category === cat);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <RiskScoreCard
        risk={result.risk}
        target={result.target}
        scannedAt={result.scannedAt}
      />

      {categories.map((cat) => {
        const findings = byCategory(cat);
        // Dependencies tend to be long → give them full width.
        const wide = cat === "dependencies";
        return (
          <CategoryCard
            key={cat}
            category={cat}
            findings={findings}
            wide={wide}
          />
        );
      })}

      {result.warnings.length > 0 && (
        <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 md:col-span-2">
          <h3 className="mb-2 text-sm font-semibold tracking-wide text-[var(--color-muted)] uppercase">
            Scanner notes
          </h3>
          <ul className="list-inside list-disc space-y-1 text-sm text-[var(--color-muted)]">
            {result.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
