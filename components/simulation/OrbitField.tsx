"use client";

/**
 * Ambient orbiting motes filling the void around the siege. MOTE_COUNT points
 * are seeded on orbital shells (radius 3.5..7), each with its own angular
 * velocity; they slowly rotate around Y. The field speeds up during "scanning"
 * (pulse-driven) and relaxes otherwise. ~15% of motes are tinted ACCENT (amber),
 * the rest FOREST_BRIGHT — restrained, low-density, dim.
 *
 * Mirrors components/tree/Particles.tsx: BufferGeometry + BufferAttribute,
 * additive PointsMaterial, dt clamp, opacity damp-in, reducedMotion early-return.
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
import {
  ACCENT,
  FOREST_BRIGHT,
  MOTE_COUNT,
  damp,
  type SimPhase,
} from "./siegeShared";

export function OrbitField({
  phase,
  pulse,
  reducedMotion,
}: {
  phase: SimPhase;
  pulse: RefObject<number>;
  reducedMotion: boolean;
}) {
  const pointsRef = useRef<Points>(null);
  const opacityRef = useRef(0);

  const { geometry, angles, radii, heights, angularVel } = useMemo(() => {
    const positions = new Float32Array(MOTE_COUNT * 3);
    const colors = new Float32Array(MOTE_COUNT * 3);
    const ang = new Float32Array(MOTE_COUNT);
    const rad = new Float32Array(MOTE_COUNT);
    const hgt = new Float32Array(MOTE_COUNT);
    const vel = new Float32Array(MOTE_COUNT);

    const cAccent = new Color(ACCENT); // mirror --color-accent #d97706
    const cForest = new Color(FOREST_BRIGHT); // mirror --color-forest-bright #22c55e

    for (let i = 0; i < MOTE_COUNT; i++) {
      const theta = Math.random() * Math.PI * 2;
      const r = 3.5 + Math.random() * 3.5; // 3.5..7
      const y = (Math.random() - 0.5) * 6;
      ang[i] = theta;
      rad[i] = r;
      hgt[i] = y;
      // Vary direction + speed for a non-uniform drift.
      vel[i] = (0.04 + Math.random() * 0.12) * (Math.random() < 0.5 ? 1 : -1);

      positions[i * 3] = r * Math.cos(theta);
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = r * Math.sin(theta);

      const c = Math.random() < 0.15 ? cAccent : cForest;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(positions, 3));
    geo.setAttribute("color", new BufferAttribute(colors, 3));
    return {
      geometry: geo,
      angles: ang,
      radii: rad,
      heights: hgt,
      angularVel: vel,
    };
  }, []);

  const material = useMemo(
    () =>
      new PointsMaterial({
        size: 0.06,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
        sizeAttenuation: true,
        vertexColors: true,
      }),
    [],
  );

  useFrame((_, delta) => {
    const pts = pointsRef.current;
    if (!pts) return;
    const dt = Math.min(delta, 0.05);
    const mat = pts.material as PointsMaterial;

    // Dim ambient density; fade in.
    opacityRef.current = damp(opacityRef.current, 0.55, 2, dt);
    mat.opacity = opacityRef.current;

    if (reducedMotion) return;

    // Speed ramps up while scanning (pulse-driven), relaxes otherwise.
    const speedMul = phase === "scanning" ? 1 + (pulse.current ?? 0) * 2.5 : 1;

    const pos = geometry.getAttribute("position") as BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < MOTE_COUNT; i++) {
      angles[i] += angularVel[i] * speedMul * dt;
      const r = radii[i];
      arr[i * 3] = r * Math.cos(angles[i]);
      arr[i * 3 + 1] = heights[i];
      arr[i * 3 + 2] = r * Math.sin(angles[i]);
    }
    pos.needsUpdate = true;
  });

  return <points ref={pointsRef} args={[geometry, material]} />;
}
