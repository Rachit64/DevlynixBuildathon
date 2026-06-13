"use client";

/**
 * Ambient particle system. Behavior is chosen by the *target* score's particle
 * mode, but the overall opacity fades in/out so switching modes is not abrupt:
 *  - "falling": withered flecks drift downward (low health)
 *  - "motes":   slow pollen floats upward (high health)
 *  - "none":    fade out
 * Kept low-density and dim to honor the calm "Silent Coder" aesthetic.
 */

import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  PointsMaterial,
} from "three";
import { damp, type AnimatedParams } from "./treeShared";

const COUNT = 60;

export function Particles({
  params,
  height,
  reducedMotion,
}: {
  params: RefObject<AnimatedParams>;
  height: number;
  reducedMotion: boolean;
}) {
  const pointsRef = useRef<Points>(null);
  const opacityRef = useRef(0);

  const { geometry, velocities } = useMemo(() => {
    const positions = new Float32Array(COUNT * 3);
    const vel = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 4;
      positions[i * 3 + 1] = Math.random() * height;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 4;
      vel[i] = 0.3 + Math.random() * 0.6;
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(positions, 3));
    return { geometry: geo, velocities: vel };
  }, [height]);

  const material = useMemo(
    () =>
      new PointsMaterial({
        size: 0.09,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
        sizeAttenuation: true,
      }),
    [],
  );

  useFrame((_, delta) => {
    const pts = pointsRef.current;
    const p = params.current;
    if (!pts || !p) return;
    const dt = Math.min(delta, 0.05);

    const mat = pts.material as PointsMaterial;
    const targetOpacity = p.particleMode === "none" ? 0 : 0.5;
    opacityRef.current = damp(opacityRef.current, targetOpacity, 2, dt);
    mat.opacity = opacityRef.current;
    (mat.color as Color).copy(p.particleColor as Color);

    if (reducedMotion || opacityRef.current < 0.01) return;

    const pos = geometry.getAttribute("position") as BufferAttribute;
    const arr = pos.array as Float32Array;
    const dir = p.particleMode === "motes" ? 1 : -1; // up vs down
    for (let i = 0; i < COUNT; i++) {
      arr[i * 3 + 1] += dir * velocities[i] * dt;
      // Gentle horizontal drift.
      arr[i * 3] += Math.sin((arr[i * 3 + 1] + i) * 0.5) * 0.002;
      // Wrap around the vertical band.
      if (arr[i * 3 + 1] > height + 0.5) arr[i * 3 + 1] = -0.3;
      if (arr[i * 3 + 1] < -0.5) arr[i * 3 + 1] = height + 0.3;
    }
    pos.needsUpdate = true;
  });

  return <points ref={pointsRef} args={[geometry, material]} />;
}
