"use client";

/**
 * Trunk + branches as a single InstancedMesh of cylinders, one per branch
 * segment. Bark color is driven by the animated health params each frame, and
 * the whole group sways/droops based on health.
 */

import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Color,
  CylinderGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from "three";
import type { TreeGeometry } from "@/lib/treeGeometry";
import type { AnimatedParams } from "./treeShared";

const UP = new Vector3(0, 1, 0);

export function TreeMesh({
  geometry,
  params,
}: {
  geometry: TreeGeometry;
  params: RefObject<AnimatedParams>;
}) {
  const meshRef = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const cylinder = useMemo(() => new CylinderGeometry(1, 1, 1, 6), []);
  const material = useMemo(
    () => new MeshStandardMaterial({ roughness: 0.9, metalness: 0 }),
    [],
  );

  // Position each cylinder instance along its segment (static skeleton).
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const q = new Quaternion();
    geometry.segments.forEach((seg, i) => {
      const dir = new Vector3().subVectors(seg.end, seg.start);
      const len = dir.length();
      const mid = new Vector3().addVectors(seg.start, seg.end).multiplyScalar(0.5);
      q.setFromUnitVectors(UP, dir.clone().normalize());
      dummy.position.copy(mid);
      dummy.quaternion.copy(q);
      // Taper: radius shrinks toward thinner outer branches.
      dummy.scale.set(seg.radius, len, seg.radius);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [geometry, dummy]);

  // Animate bark color + sway/droop of the whole tree group each frame.
  useFrame((state) => {
    const mesh = meshRef.current;
    const p = params.current;
    if (!mesh || !p) return;
    (mesh.material as MeshStandardMaterial).color.copy(p.barkColor as Color);

    const t = state.clock.elapsedTime;
    // Gentle sway when healthy; droop tilts the whole canopy forward.
    mesh.rotation.z = Math.sin(t * 0.6) * p.swayAmplitude;
    mesh.rotation.x = p.branchDroop * 0.35;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[cylinder, material, geometry.segments.length]}
      castShadow
    />
  );
}
