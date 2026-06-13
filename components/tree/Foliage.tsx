"use client";

/**
 * Instanced leaves placed at the geometry's anchor points. Each anchor has a
 * stable `rank` (0..1); a leaf is "grown" when rank < leafDensity. We animate a
 * per-instance scale toward its target (1 if grown, 0 if shed) each frame so a
 * re-scan visibly grows or sheds foliage instead of snapping — the gradual
 * transition the feature requires. Leaf color is lerped toward the health tint.
 */

import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Color,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Vector3,
} from "three";
import type { TreeGeometry } from "@/lib/treeGeometry";
import { bendPoint, damp, type AnimatedParams } from "./treeShared";

export function Foliage({
  geometry,
  params,
}: {
  geometry: TreeGeometry;
  params: RefObject<AnimatedParams>;
}) {
  const meshRef = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const leaf = useMemo(() => new PlaneGeometry(0.52, 0.52), []);
  const material = useMemo(
    () =>
      new MeshStandardMaterial({
        roughness: 0.8,
        metalness: 0,
        transparent: true,
        opacity: 0.95,
      }),
    [],
  );

  // Per-instance current scale (animated) and a small random rotation/size.
  const state = useMemo(() => {
    return geometry.anchors.map((a) => ({
      scale: 0,
      jitterSize: 0.7 + a.rank * 0.6,
      rotY: a.rank * Math.PI * 2,
    }));
  }, [geometry]);

  const bent = useMemo(() => new Vector3(), []);

  useLayoutEffect(() => {
    // Reset animation when geometry (target) changes so it grows in fresh.
    state.forEach((s) => (s.scale = 0));
  }, [state]);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    const p = params.current;
    if (!mesh || !p) return;

    (mesh.material as MeshStandardMaterial).color.copy(p.leafColor as Color);

    const dt = Math.min(delta, 0.05);
    geometry.anchors.forEach((a, i) => {
      const grown = a.rank < p.leafDensity;
      const target = grown ? state[i].jitterSize : 0;
      state[i].scale = damp(state[i].scale, target, 6, dt);

      bendPoint(a.position, p.branchDroop, geometry.height, bent);
      dummy.position.copy(bent);
      dummy.rotation.set(0, state[i].rotY, a.rank * 0.8);
      const s = Math.max(0.0001, state[i].scale);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[leaf, material, geometry.anchors.length]}
    />
  );
}
