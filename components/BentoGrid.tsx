"use client";

import { useState } from "react";

import type { Category, ScanResult, Severity } from "@/lib/types";
import { RiskScoreCard } from "./RiskScoreCard";
import { CategoryCard } from "./CategoryCard";
import { ActionPlan } from "./ActionPlan";
import { FilterBar } from "./FilterBar";
import { SeverityPieChart } from "./SeverityPieChart";

/** Categories shown for each scan type, in display order. */
const URL_CATEGORIES: Category[] = ["headers", "transport", "tls", "xss"];
const REPO_CATEGORIES: Category[] = ["dependencies"];

export function BentoGrid({ result }: { result: ScanResult }) {
  const categories = result.type === "repo" ? REPO_CATEGORIES : URL_CATEGORIES;

  // Report interactivity lives here: severity pills (in RiskScoreCard) and
  // category chips (in FilterBar) both narrow which findings render.
  const [activeSeverities, setActiveSeverities] = useState<Set<Severity>>(
    () => new Set(),
  );
  const [activeCategory, setActiveCategory] = useState<Category | null>(null);

  const hasActiveFilter = activeSeverities.size > 0 || activeCategory !== null;

  function toggleSeverity(sev: Severity) {
    setActiveSeverities((prev) => {
      const next = new Set(prev);
      if (next.has(sev)) next.delete(sev);
      else next.add(sev);
      return next;
    });
  }

  function clearFilters() {
    setActiveSeverities(new Set());
    setActiveCategory(null);
  }

  // Findings matching the active severity filter (category filtering is applied
  // per-card below, since each card is already scoped to one category).
  const matchesSeverity = (sev: Severity) =>
    activeSeverities.size === 0 || activeSeverities.has(sev);

  const findingsFor = (cat: Category) =>
    result.findings.filter((f) => f.category === cat && matchesSeverity(f.severity));

  const visibleCategories = categories.filter(
    (cat) => activeCategory === null || activeCategory === cat,
  );

  const totalVisible = visibleCategories.reduce(
    (sum, cat) => sum + findingsFor(cat).length,
    0,
  );

  return (
    <div className="stagger grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <RiskScoreCard
        risk={result.risk}
        target={result.target}
        scannedAt={result.scannedAt}
        activeSeverities={activeSeverities}
        onToggleSeverity={toggleSeverity}
      />

      <SeverityPieChart counts={result.risk.counts} />

      <ActionPlan findings={result.findings} />

      <FilterBar
        categories={categories}
        activeCategory={activeCategory}
        onSelectCategory={setActiveCategory}
        hasActiveFilter={hasActiveFilter}
        onClear={clearFilters}
      />

      {visibleCategories.map((cat) => {
        // Dependencies tend to be long → give them full width.
        const wide = cat === "dependencies";
        return (
          <CategoryCard
            key={cat}
            category={cat}
            findings={findingsFor(cat)}
            wide={wide}
          />
        );
      })}

      {hasActiveFilter && totalVisible === 0 && (
        <section className="glass-card card-rise border-dashed p-8 text-center text-sm text-[var(--color-muted)] md:col-span-2 xl:col-span-3">
          No findings match the current filter.{" "}
          <button
            type="button"
            onClick={clearFilters}
            className="underline decoration-[var(--color-forest-dim)] underline-offset-2 hover:decoration-[var(--color-forest-bright)]"
          >
            Clear filters
          </button>
        </section>
      )}

      {result.warnings.length > 0 && (
        <section className="glass-card card-rise p-5 md:col-span-2 xl:col-span-3">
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
