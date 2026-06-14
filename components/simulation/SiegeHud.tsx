"use client";

/**
 * DOM overlay listing each probe with a severity dot, label, attack-class, and a
 * TEXT verdict pill. This is NOT WebGL — it carries accessibility because the
 * canvas itself is aria-hidden. Verdicts are conveyed by text (not color alone)
 * for WCAG-AA. Unresolved rows pulse softly; resolved rows show the final
 * verdict. All colors via var(--color-*) + color-mix.
 *
 * The page composes this over the canvas (e.g. absolute-positioned); this
 * component owns its panel chrome but not its placement.
 */

import {
  ATTACK_CLASS_LABELS,
  VERDICT_LABELS,
  type AttackClass,
} from "@/lib/simulateTypes";
import type { SimAttack, SimPhase, Verdict } from "./siegeShared";
import type { BeamLane } from "./useSiegeTimeline";

const SEV_VAR: Record<string, string> = {
  critical: "var(--color-sev-critical)",
  high: "var(--color-sev-high)",
  medium: "var(--color-sev-medium)",
  low: "var(--color-sev-low)",
  info: "var(--color-sev-info)",
};

const VERDICT_VAR: Record<Verdict, string> = {
  vulnerable: "var(--color-sev-critical)",
  defended: "var(--color-forest-bright)",
  inconclusive: "var(--color-accent)",
};

function classLabel(attackClass: string): string {
  return ATTACK_CLASS_LABELS[attackClass as AttackClass] ?? attackClass;
}

export function SiegeHud({
  attacks,
  lanes,
  phase,
}: {
  attacks: SimAttack[];
  lanes: BeamLane[];
  phase: SimPhase;
}) {
  // Map lane status by attack id (lanes mirror attacks order, but be safe).
  const statusById = new Map<string, BeamLane["status"]>();
  for (const lane of lanes) statusById.set(lane.attack.id, lane.status);

  return (
    <div
      className="glass-card w-full max-w-sm p-4 text-sm"
      role="region"
      aria-label="Attack simulation results"
    >
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
        {phase === "complete"
          ? "Simulation complete"
          : phase === "resolving"
            ? "Resolving probes…"
            : phase === "scanning"
              ? "Probing target…"
              : "Attack suite"}
      </h3>
      <ul className="flex flex-col gap-2">
        {attacks.map((attack) => {
          const status = statusById.get(attack.id) ?? "pending";
          const resolved = status === "resolved";
          const sevColor = SEV_VAR[attack.severity] ?? SEV_VAR.info;
          const verdictColorVar = VERDICT_VAR[attack.verdict];
          const pulsing = !resolved && (phase === "resolving" || phase === "scanning");

          return (
            <li
              key={attack.id}
              className="flex items-center gap-2.5"
              style={{ opacity: pulsing ? 0.7 : 1 }}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full motion-reduce:!animate-none"
                aria-hidden
                style={{
                  backgroundColor: sevColor,
                  animation: pulsing
                    ? "soft-pulse 1.2s ease-in-out infinite"
                    : undefined,
                }}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-[var(--color-text)]">
                  {attack.label}
                </span>
                <span className="block truncate text-xs text-[var(--color-muted)]">
                  {classLabel(attack.attackClass)}
                </span>
              </span>
              {resolved ? (
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold"
                  style={{
                    color: verdictColorVar,
                    backgroundColor: `color-mix(in srgb, ${verdictColorVar} 14%, transparent)`,
                    border: `1px solid color-mix(in srgb, ${verdictColorVar} 30%, transparent)`,
                  }}
                >
                  {VERDICT_LABELS[attack.verdict]}
                </span>
              ) : (
                <span className="shrink-0 text-xs text-[var(--color-muted)]">
                  {phase === "idle" ? "queued" : "…"}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
