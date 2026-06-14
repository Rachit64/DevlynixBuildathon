import type { Category } from "@/lib/types";
import { CATEGORY_LABELS } from "@/lib/types";

interface FilterBarProps {
  categories: Category[];
  activeCategory: Category | null;
  onSelectCategory: (category: Category | null) => void;
  /** Whether any filter (category or severity) is currently active. */
  hasActiveFilter: boolean;
  onClear: () => void;
}

/**
 * Category chips that narrow the visible findings. A single active category at a
 * time (click again or "Clear filters" to reset). Active chips fill with forest
 * tones; the clear affordance only appears when a filter is active.
 */
export function FilterBar({
  categories,
  activeCategory,
  onSelectCategory,
  hasActiveFilter,
  onClear,
}: FilterBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 md:col-span-2 xl:col-span-3">
      <span className="mr-1 text-xs uppercase tracking-wide text-[var(--color-muted)]">
        Filter
      </span>
      {categories.map((cat) => {
        const active = activeCategory === cat;
        return (
          <button
            key={cat}
            type="button"
            onClick={() => onSelectCategory(active ? null : cat)}
            aria-pressed={active}
            className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[.97] motion-reduce:transition-colors motion-reduce:hover:translate-y-0"
            style={{
              backgroundColor: active
                ? "var(--color-forest-dim)"
                : "var(--color-surface-2)",
              color: active ? "var(--color-text)" : "var(--color-muted)",
              border: active
                ? "1px solid var(--color-forest)"
                : "1px solid transparent",
            }}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        );
      })}
      {hasActiveFilter && (
        <button
          type="button"
          onClick={onClear}
          className="ml-1 rounded-lg px-3 py-1.5 text-xs text-[var(--color-muted)] underline decoration-[var(--color-border)] underline-offset-2 transition-colors hover:text-[var(--color-text)] hover:decoration-[var(--color-forest-bright)]"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
