"use client";

/**
 * Non-WebGL fallback for the orbital-siege scene. Pure DOM (no canvas) so the
 * simulation always renders something meaningful if WebGL is unavailable or the
 * scene errors. A concentric "target" sits at center; during "scanning" the
 * project's soft-pulse dot trio plays; on "complete" three verdict chips count
 * defended / vulnerable / inconclusive. All colors via var(--color-*).
 */

import { useMemo } from "react";
import type { SimAttack, SimPhase } from "./siegeShared";

export function SiegeFallback({
  attacks,
  phase,
}: {
  attacks: SimAttack[];
  phase: SimPhase;
}) {
  const counts = useMemo(() => {
    let defended = 0;
    let vulnerable = 0;
    let inconclusive = 0;
    for (const a of attacks) {
      if (a.verdict === "defended") defended++;
      else if (a.verdict === "vulnerable") vulnerable++;
      else inconclusive++;
    }
    return { defended, vulnerable, inconclusive };
  }, [attacks]);

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
      {/* Concentric target rings. */}
      <div
        className="relative flex items-center justify-center rounded-full"
        style={{
          width: "min(60%, 220px)",
          aspectRatio: "1 / 1",
          border: "2px solid color-mix(in srgb, var(--color-forest) 55%, transparent)",
        }}
      >
        <div
          className="absolute rounded-full"
          style={{
            inset: "16%",
            border: "1.5px solid color-mix(in srgb, var(--color-forest-dim) 45%, transparent)",
          }}
        />
        <div
          className="absolute rounded-full"
          style={{
            inset: "34%",
            border: "1.5px solid color-mix(in srgb, var(--color-forest-bright) 50%, transparent)",
          }}
        />
        <div
          className="rounded-full"
          style={{
            width: "20%",
            aspectRatio: "1 / 1",
            backgroundColor: "color-mix(in srgb, var(--color-forest-bright) 70%, transparent)",
          }}
        />
      </div>

      {/* Phase status under the target. */}
      <div className="absolute bottom-4 left-0 right-0 flex justify-center">
        {phase === "scanning" && (
          <span className="flex items-center gap-2 text-xs text-[var(--color-muted)]">
            <span className="flex gap-1" aria-hidden>
              <span className="h-2 w-2 rounded-full bg-[var(--color-forest-bright)] [animation:soft-pulse_1.2s_ease-in-out_infinite]" />
              <span className="h-2 w-2 rounded-full bg-[var(--color-forest-bright)] [animation:soft-pulse_1.2s_ease-in-out_infinite_0.2s]" />
              <span className="h-2 w-2 rounded-full bg-[var(--color-forest-bright)] [animation:soft-pulse_1.2s_ease-in-out_infinite_0.4s]" />
            </span>
            Probing target…
          </span>
        )}

        {phase === "complete" && (
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-medium">
            <span
              className="rounded-full px-2.5 py-1"
              style={{
                color: "var(--color-forest-bright)",
                backgroundColor: "color-mix(in srgb, var(--color-forest-bright) 14%, transparent)",
                border: "1px solid color-mix(in srgb, var(--color-forest-bright) 30%, transparent)",
              }}
            >
              {counts.defended} defended
            </span>
            <span
              className="rounded-full px-2.5 py-1"
              style={{
                color: "var(--color-sev-critical)",
                backgroundColor: "color-mix(in srgb, var(--color-sev-critical) 14%, transparent)",
                border: "1px solid color-mix(in srgb, var(--color-sev-critical) 30%, transparent)",
              }}
            >
              {counts.vulnerable} vulnerable
            </span>
            <span
              className="rounded-full px-2.5 py-1"
              style={{
                color: "var(--color-accent)",
                backgroundColor: "color-mix(in srgb, var(--color-accent) 14%, transparent)",
                border: "1px solid color-mix(in srgb, var(--color-accent) 30%, transparent)",
              }}
            >
              {counts.inconclusive} inconclusive
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
