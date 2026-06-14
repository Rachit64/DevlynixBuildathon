"use client";

/**
 * The orbital-siege 3D scene — the visual centerpiece of "Simulate Attacks".
 *
 * A glowing TARGET SPHERE (the website) wrapped in a translucent SHIELD sits at
 * center. Each safe susceptibility probe streams in as a colored BEAM from an
 * orbital slot on a timeline: defended beams ricochet off the shield (green),
 * vulnerable beams pierce to the surface (red), inconclusive beams glance off
 * (amber). A slow auto-orbiting camera group makes it cinematic; ambient motes
 * fill the void.
 *
 * SAFETY: the "attacks" are benign, non-destructive susceptibility checks. This
 * scene is the dramatization only — it performs NO network/offensive action.
 *
 * CLOCK CONTRACT (single driver): the master useFrame below computes
 * `now = state.clock.elapsedTime * 1000` (milliseconds) and is the ONLY place
 * that calls `advance(now)`. The beams (AttackBeam) and rings (ImpactBurst) read
 * the same clock the same way, so all timing shares one source of truth — no
 * setInterval, no extra rAF, no double timers.
 *
 * Imported with next/dynamic + ssr:false by the page (R3F is client-only), and
 * wrapped in SiegeErrorBoundary + SiegeFallback there.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, type RootState } from "@react-three/fiber";
import { Color, Group, Vector3 } from "three";

import {
  FOREST_BRIGHT,
  RING_POOL,
  SEV,
  verdictColor,
  type SimAttack,
  type SimPhase,
  type Verdict,
} from "./siegeShared";
import { useSiegeTimeline } from "./useSiegeTimeline";
import { TargetSphere } from "./TargetSphere";
import { ShieldLayer } from "./ShieldLayer";
import { AttackBeam } from "./AttackBeam";
import { ImpactBurst, type ImpactSlot } from "./ImpactBurst";
import { OrbitField } from "./OrbitField";
import { SiegeHud } from "./SiegeHud";
import type { BeamLane } from "./useSiegeTimeline";

// Copied verbatim from components/tree/HealthTree.tsx.
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return reduced;
}

const VULN_COLOR = new Color(SEV.critical); // mirror --color-sev-critical #dc2626
const HEALTHY_COLOR = new Color(FOREST_BRIGHT); // mirror --color-forest-bright #22c55e

function SiegeWorld({
  attacks,
  phase,
  reducedMotion,
  onLanes,
}: {
  attacks: SimAttack[];
  phase: SimPhase;
  reducedMotion: boolean;
  onLanes: (lanes: BeamLane[]) => void;
}) {
  const { lanes, vulnerableCount, pulseRef, advance } = useSiegeTimeline({
    attacks,
    phase,
    reducedMotion,
  });

  // Expose the (stable) lanes array to the page-level HUD once.
  useEffect(() => {
    onLanes(lanes);
  }, [lanes, onLanes]);

  // Shared refs.
  const glow = useRef<Color>(new Color(FOREST_BRIGHT));
  const lastEvent = useRef<{ verdict: Verdict; at: number } | null>(null);
  const impactPool = useRef<ImpactSlot[]>(
    Array.from({ length: RING_POOL }, () => ({
      active: false,
      startedAt: 0,
      position: new Vector3(),
      color: new Color(),
    })),
  );
  const nextSlot = useRef(0);
  const orbitGroup = useRef<Group>(null);

  // Reusable scratch colors so the per-frame target glow allocates nothing.
  const glowTarget = useMemo(() => new Color(), []);

  // Latest frame time in ms (set by the master useFrame each tick). handleImpact
  // is called from the beam's frame AFTER the master frame ran this tick, so this
  // already holds the current `now` — keeping impact timestamps on the one clock.
  const frameNow = useRef(0);

  const handleImpact = (
    _laneIndex: number,
    verdict: Verdict,
    worldPos: Vector3,
  ) => {
    // Use the same clock units (ms) for the event timestamp.
    const now = frameNow.current;
    lastEvent.current = { verdict, at: now };

    // Claim a free impact slot round-robin.
    const pool = impactPool.current;
    let idx = -1;
    for (let i = 0; i < RING_POOL; i++) {
      const cand = (nextSlot.current + i) % RING_POOL;
      if (!pool[cand].active) {
        idx = cand;
        break;
      }
    }
    if (idx === -1) idx = nextSlot.current % RING_POOL; // overwrite oldest
    nextSlot.current = (idx + 1) % RING_POOL;

    const slot = pool[idx];
    slot.active = true;
    slot.startedAt = now;
    slot.position.copy(worldPos);
    slot.color.set(verdictColor(verdict));

    // Vulnerable impacts nudge the glow toward red immediately.
    if (verdict === "vulnerable") glow.current.lerp(VULN_COLOR, 0.25);
  };

  // SINGLE master useFrame — the only driver for the whole scene.
  useFrame((state: RootState, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = state.clock.elapsedTime * 1000; // ms — shared by everything
    frameNow.current = now;

    // Advance logical timeline exactly once per frame.
    advance(now);

    // Slow auto-orbit (rotating the wrapping group orbits the camera view).
    const grp = orbitGroup.current;
    if (grp && !reducedMotion) {
      grp.rotation.y += dt * 0.12;
    }

    // Damp glow from healthy → critical by the vulnerable fraction (frame-rate
    // independent lerp, same easing curve as siegeShared.damp but for Color).
    const frac = attacks.length > 0 ? vulnerableCount / attacks.length : 0;
    glowTarget.copy(HEALTHY_COLOR).lerp(VULN_COLOR, frac);
    glow.current.lerp(glowTarget, 1 - Math.exp(-2 * dt));
  });

  return (
    <>
      {/* Lighting: mirror HealthTree but cooler/airier for the mint void. */}
      <hemisphereLight args={["#ffffff", "#dcfce7", 0.9]} />
      <directionalLight position={[3, 5, 4]} intensity={0.9} color="#fff7ed" />
      <ambientLight intensity={0.45} />

      <group ref={orbitGroup}>
        <TargetSphere
          glow={glow}
          phase={phase}
          pulse={pulseRef}
          reducedMotion={reducedMotion}
        />
        <ShieldLayer
          phase={phase}
          lastEvent={lastEvent}
          reducedMotion={reducedMotion}
        />
        <AttackBeam
          lanes={lanes}
          reducedMotion={reducedMotion}
          onImpact={handleImpact}
        />
        <ImpactBurst poolRef={impactPool} reducedMotion={reducedMotion} />
        <OrbitField phase={phase} pulse={pulseRef} reducedMotion={reducedMotion} />
      </group>
    </>
  );
}

export default function SiegeScene({
  attacks,
  phase,
  onLanes,
}: {
  attacks: SimAttack[];
  phase: SimPhase;
  /**
   * Optional: receive the scene's live (stable, mutated-in-place) lanes array so
   * the page can feed it to <SiegeHud> alongside this canvas. The HUD itself is
   * DOM and is NOT rendered here.
   */
  onLanes?: (lanes: BeamLane[]) => void;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const handleLanes = useMemo(
    () => onLanes ?? (() => {}),
    [onLanes],
  );

  return (
    <Canvas
      camera={{ position: [0, 1.5, 9], fov: 42 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
      style={{ width: "100%", height: "100%" }}
    >
      <SiegeWorld
        attacks={attacks}
        phase={phase}
        reducedMotion={reducedMotion}
        onLanes={handleLanes}
      />
    </Canvas>
  );
}

// Re-export the HUD so the page can `import { SiegeHud } from ".../SiegeScene"`
// if it prefers a single import site, while keeping SiegeScene the default.
export { SiegeHud };
