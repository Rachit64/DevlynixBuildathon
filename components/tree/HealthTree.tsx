"use client";

/**
 * The 3D "tree of health" — centerpiece of the score card.
 *
 * Renders a procedurally generated, seeded tree whose foliage, color, blooms,
 * droop, and ambient particles reflect the 0–100 safety score. A scene-level
 * `AnimatedParams` ref is lerped toward the score's target params each frame
 * (TreeScene), so changing scores transition gradually rather than snapping.
 *
 * Imported with next/dynamic + ssr:false from RiskScoreCard (R3F is client-only).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";

import { buildTreeGeometry } from "@/lib/treeGeometry";
import { treeParamsForScore } from "@/lib/treeHealth";
import { TreeMesh } from "./TreeMesh";
import { Foliage } from "./Foliage";
import { Blooms } from "./Blooms";
import { Particles } from "./Particles";
import {
  damp,
  paramsToAnimated,
  type AnimatedParams,
} from "./treeShared";
import { useFrame } from "@react-three/fiber";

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

function TreeScene({
  target,
  score,
  reducedMotion,
}: {
  target: string;
  score: number;
  reducedMotion: boolean;
}) {
  // Skeleton recomputed only when the target changes (seeded determinism).
  const geometry = useMemo(() => buildTreeGeometry(target), [target]);

  // Animated params mirror, lerped toward the score's target each frame.
  const animated = useRef<AnimatedParams>(
    paramsToAnimated(treeParamsForScore(score)),
  );

  // Target params recomputed when score changes (object identity stable otherwise).
  const targetParams = useMemo(() => treeParamsForScore(score), [score]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const a = animated.current;
    const k = 2.2; // ~1–2s to fully transition
    a.health = damp(a.health, targetParams.health, k, dt);
    a.leafDensity = damp(a.leafDensity, targetParams.leafDensity, k, dt);
    a.bloomCount = damp(a.bloomCount, targetParams.bloomCount, k, dt);
    a.branchDroop = damp(a.branchDroop, targetParams.branchDroop, k, dt);
    a.swayAmplitude = damp(a.swayAmplitude, targetParams.swayAmplitude, k, dt);
    a.leafColor.lerp(targetParams.leafColor, 1 - Math.exp(-k * dt));
    a.barkColor.lerp(targetParams.barkColor, 1 - Math.exp(-k * dt));
    a.particleColor.lerp(targetParams.particleColor, 1 - Math.exp(-k * dt));
    // Mode is discrete; adopt the target's mode (Particles fades opacity).
    a.particleMode = targetParams.particleMode;
  });

  return (
    <>
      {/* Bright, airy lighting for the light biophilic card — sky above, soft
          mint bounce below, warm sun key so foliage pops on white. */}
      <hemisphereLight args={["#ffffff", "#dcfce7", 1.05]} />
      <directionalLight position={[3, 6, 4]} intensity={1.0} color="#fff7ed" />
      <ambientLight intensity={0.35} />
      <group position={[0, -2.4, 0]}>
        <TreeMesh geometry={geometry} params={animated} />
        <Foliage geometry={geometry} params={animated} />
        <Blooms geometry={geometry} params={animated} />
        <Particles
          params={animated}
          height={geometry.height}
          reducedMotion={reducedMotion}
        />
      </group>
    </>
  );
}

export default function HealthTree({
  score,
  target,
}: {
  score: number;
  target: string;
}) {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <Canvas
      camera={{ position: [0, 0.5, 9], fov: 40 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
      style={{ width: "100%", height: "100%" }}
    >
      <TreeScene target={target} score={score} reducedMotion={reducedMotion} />
    </Canvas>
  );
}
