"use client";

/**
 * Blossoms placed on a stable subset of the outer anchors. The number visible
 * is driven by `bloomCount` (0 below the bloom threshold, up to MAX_BLOOMS at
 * full health). Each blossom springs its scale in/out smoothly so blooming
 * looks gradual. Muted blush color — deliberately not neon pink.
 */

import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Color,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from "three";
import type { TreeGeometry } from "@/lib/treeGeometry";
import { MAX_BLOOMS } from "@/lib/treeHealth";
import { bendPoint, damp, type AnimatedParams } from "./treeShared";

const BLOOM_COLOR = new Color("#f9a8c4"); // soft blossom pink (light scene)

export function Blooms({
  geometry,
  params,
}: {
  geometry: TreeGeometry;
  params: RefObject<AnimatedParams>;
}) {
  const meshRef = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const blossom = useMemo(() => new SphereGeometry(0.12, 8, 8), []);
  const material = useMemo(
    () =>
      new MeshStandardMaterial({
        color: BLOOM_COLOR,
        roughness: 0.6,
        metalness: 0,
        emissive: new Color("#fbcfe0"), // soft warm lift so blooms glow gently on the light card
        emissiveIntensity: 0.2,
      }),
    [],
  );

  // Pick the MAX_BLOOMS outermost anchors (deepest branches) as bloom sites,
  // ordered by rank for stable reveal as bloomCount grows.
  const bloomAnchors = useMemo(() => {
    return [...geometry.anchors]
      .filter((a) => a.branchDepth >= 3)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, MAX_BLOOMS);
  }, [geometry]);

  const scales = useMemo(
    () => bloomAnchors.map(() => 0),
    [bloomAnchors],
  );
  const bent = useMemo(() => new Vector3(), []);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    const p = params.current;
    if (!mesh || !p) return;
    const dt = Math.min(delta, 0.05);

    bloomAnchors.forEach((a, i) => {
      const visible = i < p.bloomCount;
      scales[i] = damp(scales[i], visible ? 1 : 0, 5, dt);

      bendPoint(a.position, p.branchDroop, geometry.height, bent);
      dummy.position.copy(bent);
      const s = Math.max(0.0001, scales[i]);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (bloomAnchors.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[blossom, material, bloomAnchors.length]}
    />
  );
}
