"use client";

/**
 * The glowing central sphere = the website under siege. Its emissive color is
 * driven by SiegeScene's `glow` ref (forest-green when healthy, drifting red as
 * vulnerabilities land). A faint additive halo gives an "energy core" read
 * without resorting to neon. During "scanning" the emissive intensity breathes
 * with the charging pulse.
 */

import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
} from "three";
import { TARGET_RADIUS, FOREST_BRIGHT, type SimPhase } from "./siegeShared";

export function TargetSphere({
  glow,
  phase,
  pulse,
  reducedMotion,
}: {
  glow: RefObject<Color>;
  phase: SimPhase;
  pulse: RefObject<number>;
  reducedMotion: boolean;
}) {
  const coreRef = useRef<Mesh>(null);
  const haloRef = useRef<Mesh>(null);

  const geometry = useMemo(() => new SphereGeometry(TARGET_RADIUS, 48, 48), []);
  const haloGeometry = useMemo(
    () => new SphereGeometry(TARGET_RADIUS * 1.08, 32, 32),
    [],
  );

  const material = useMemo(
    () =>
      new MeshStandardMaterial({
        color: "#ffffff", // mirror --color-surface (#ffffff)
        roughness: 0.35,
        metalness: 0.1,
        emissive: new Color(FOREST_BRIGHT),
        emissiveIntensity: 0.3,
      }),
    [],
  );

  const haloMaterial = useMemo(
    () =>
      new MeshBasicMaterial({
        color: new Color(FOREST_BRIGHT),
        transparent: true,
        opacity: 0.15,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );

  useFrame((state) => {
    const core = coreRef.current;
    const halo = haloRef.current;
    if (!core || !halo) return;

    const mat = core.material as MeshStandardMaterial;
    const haloMat = halo.material as MeshBasicMaterial;

    // Drive emissive + halo tint from the shared glow color.
    const g = glow.current;
    if (g) {
      mat.emissive.copy(g);
      haloMat.color.copy(g);
    }

    // Charging breath during scanning, calmer otherwise.
    const p = phase === "scanning" ? (pulse.current ?? 0) : 0;
    mat.emissiveIntensity = 0.25 + 0.35 * p;
    haloMat.opacity = 0.12 + 0.08 * p;

    if (!reducedMotion) {
      const t = state.clock.elapsedTime;
      const s = 1 + Math.sin(t * 1.4) * 0.02;
      core.scale.setScalar(s);
      halo.scale.setScalar(s);
    }
  });

  return (
    <group>
      <mesh ref={coreRef} args={[geometry, material]} />
      <mesh ref={haloRef} args={[haloGeometry, haloMaterial]} />
    </group>
  );
}
