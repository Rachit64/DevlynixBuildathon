"use client";

/**
 * Logical timeline driver for the orbital-siege scene.
 *
 * This hook owns ONLY the LOGICAL timing of the siege — it has NO timers of its
 * own (no setInterval, no rAF). SiegeScene's single master useFrame calls
 * `advance(now)` exactly once per frame with `now = state.clock.elapsedTime *
 * 1000` (milliseconds). Every other component reads the live `lanes` array,
 * which is mutated IN PLACE (stable identity) so children see status changes
 * without React re-renders.
 *
 * Clock contract: everything is in MILLISECONDS off the same R3F clock. The
 * beams compute their progress from the same `now` against `lane.startedAt`,
 * so there is a single source of truth for time.
 */

import { useMemo, useRef, type RefObject } from "react";
import {
  BEAM_STAGGER_MS,
  BEAM_TRAVEL_MS,
  orbitSlot,
  type OrbitSlot,
  type SimAttack,
  type SimPhase,
} from "./siegeShared";

export interface BeamLane {
  attack: SimAttack;
  slot: OrbitSlot;
  status: "pending" | "incoming" | "resolved";
  /** ms timestamp (R3F clock) at which this beam fired; null until launched. */
  startedAt: number | null;
  /** Latch so onImpact fires exactly once per lane. */
  fired: boolean;
}

export interface SiegeTimeline {
  lanes: BeamLane[];
  resolvedCount: number;
  vulnerableCount: number;
  allResolved: boolean;
  /** 0..1 charging sine for the "scanning" phase. */
  pulseRef: RefObject<number>;
  advance: (now: number) => void;
}

export function useSiegeTimeline({
  attacks,
  phase,
  reducedMotion,
}: {
  attacks: SimAttack[];
  phase: SimPhase;
  reducedMotion: boolean;
}): SiegeTimeline {
  // Stable lanes array — rebuilt only when the attack set changes. Children read
  // its members' live (mutated) fields, so we never want a new array per frame.
  const lanes = useMemo<BeamLane[]>(
    () =>
      attacks.map((attack, i) => ({
        attack,
        slot: orbitSlot(i, attacks.length),
        status: "pending",
        startedAt: null,
        fired: false,
      })),
    [attacks],
  );

  const pulseRef = useRef<number>(0);

  // Mutable counters mirrored onto the returned object each advance().
  const counts = useRef({ resolved: 0, vulnerable: 0, allResolved: false });

  // t0 = ms timestamp of the first frame we observed phase === "resolving".
  const t0Ref = useRef<number | null>(null);

  // Track the last phase so we can reset lane state on transitions.
  const lastPhaseRef = useRef<SimPhase | null>(null);

  // The object identity is stable; we patch its count fields in advance().
  const timeline = useRef<SiegeTimeline>({
    lanes,
    resolvedCount: 0,
    vulnerableCount: 0,
    allResolved: false,
    pulseRef,
    advance: () => {},
  });
  // Keep the live lanes reference current (handles attack-set changes).
  timeline.current.lanes = lanes;

  const advance = (now: number) => {
    const phaseChanged = lastPhaseRef.current !== phase;

    // --- reduced motion: collapse to the final state immediately ---------
    if (reducedMotion) {
      let vulnerable = 0;
      for (const lane of lanes) {
        lane.status = "resolved";
        lane.startedAt = lane.startedAt ?? now;
        // NOTE: do NOT reset `fired` here — the beam latches it to true after
        // firing onImpact once. Resetting it every frame would double-fire.
        if (lane.attack.verdict === "vulnerable") vulnerable++;
      }
      counts.current.resolved = lanes.length;
      counts.current.vulnerable = vulnerable;
      counts.current.allResolved = true;
      lastPhaseRef.current = phase;
      timeline.current.resolvedCount = lanes.length;
      timeline.current.vulnerableCount = vulnerable;
      timeline.current.allResolved = true;
      return;
    }

    if (phase === "idle" || phase === "scanning") {
      // Reset to pre-launch state when (re)entering idle/scanning.
      if (phaseChanged) {
        t0Ref.current = null;
        for (const lane of lanes) {
          lane.status = "pending";
          lane.startedAt = null;
          lane.fired = false;
        }
      }
      // Charging loop: smooth 0..1 sine the sphere/shield/motes read.
      pulseRef.current =
        phase === "scanning" ? 0.5 + 0.5 * Math.sin(now * 0.004) : 0;
      counts.current.resolved = 0;
      counts.current.vulnerable = 0;
      counts.current.allResolved = false;
    } else {
      // --- resolving / complete: fire beams on the stagger schedule -------
      if (phaseChanged && phase === "resolving") {
        // Record t0 on the first resolving frame.
        t0Ref.current = now;
        for (const lane of lanes) {
          lane.status = "pending";
          lane.startedAt = null;
          lane.fired = false;
        }
      }
      if (t0Ref.current === null) t0Ref.current = now;
      const t0 = t0Ref.current;

      // Compress the stagger so a large report still finishes within ~12s.
      const stagger =
        attacks.length > 0
          ? Math.min(BEAM_STAGGER_MS, 12000 / attacks.length)
          : BEAM_STAGGER_MS;

      let resolved = 0;
      let vulnerable = 0;
      lanes.forEach((lane, i) => {
        const fireAt = t0 + i * stagger;
        if (lane.status === "pending" && now >= fireAt) {
          lane.status = "incoming";
          lane.startedAt = fireAt; // align to schedule, not first-seen frame
        }
        if (lane.status === "incoming" && lane.startedAt !== null) {
          if (now - lane.startedAt >= BEAM_TRAVEL_MS) {
            // The beam itself flips status + fires onImpact via its fired latch
            // in AttackBeam; we leave that to the beam so impact + status are
            // atomic. But guard counts here from the lane's own fields.
          }
        }
        if (lane.status === "resolved") {
          resolved++;
          if (lane.attack.verdict === "vulnerable") vulnerable++;
        }
      });

      counts.current.resolved = resolved;
      counts.current.vulnerable = vulnerable;
      counts.current.allResolved = lanes.length > 0 && resolved === lanes.length;
      pulseRef.current = 0;
    }

    lastPhaseRef.current = phase;
    timeline.current.resolvedCount = counts.current.resolved;
    timeline.current.vulnerableCount = counts.current.vulnerable;
    timeline.current.allResolved = counts.current.allResolved;
  };

  timeline.current.advance = advance;
  timeline.current.pulseRef = pulseRef;
  return timeline.current;
}
