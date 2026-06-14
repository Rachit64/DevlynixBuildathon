import type { Verdict } from "@/lib/simulateTypes";
import { VERDICT_LABELS } from "@/lib/simulateTypes";

/**
 * Verdict pill — same pill language as SeverityBadge (inline-flex, color-mix 14%
 * bg / 30% border, 1.5 dot) so the simulate report reads as one design system.
 * Colors map to the severity tokens: defended → low (green), vulnerable →
 * critical (red), inconclusive → accent (amber).
 */
const VERDICT_STYLES: Record<Verdict, { color: string }> = {
  defended: { color: "var(--color-sev-low)" },
  vulnerable: { color: "var(--color-sev-critical)" },
  inconclusive: { color: "var(--color-accent)" },
};

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const { color } = VERDICT_STYLES[verdict];
  const label = VERDICT_LABELS[verdict];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium"
      style={{
        color,
        backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
        border: `1px solid color-mix(in srgb, ${color} 30%, transparent)`,
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden
      />
      {label}
    </span>
  );
}
