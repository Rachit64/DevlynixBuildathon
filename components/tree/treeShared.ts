/**
 * Shared types/helpers for the health-tree R3F components.
 *
 * The scene keeps a single mutable `AnimatedParams` object that is lerped
 * toward the score's target params each frame (see HealthTree). Child meshes
 * read from it every frame so visuals transition smoothly rather than snapping.
 */

import { Color, Vector3 } from "three";
import type { ParticleMode, TreeParams } from "@/lib/treeHealth";

/** Mutable, frame-animated mirror of TreeParams (Colors mutated in place). */
export interface AnimatedParams {
  health: number;
  leafDensity: number;
  leafColor: Color;
  barkColor: Color;
  bloomCount: number;
  branchDroop: number;
  swayAmplitude: number;
  particleColor: Color;
  /** Target mode is discrete; we cross-fade via density, not blend modes. */
  particleMode: ParticleMode;
}

export function paramsToAnimated(p: TreeParams): AnimatedParams {
  return {
    health: p.health,
    leafDensity: p.leafDensity,
    leafColor: p.leafColor.clone(),
    barkColor: p.barkColor.clone(),
    bloomCount: p.bloomCount,
    branchDroop: p.branchDroop,
    swayAmplitude: p.swayAmplitude,
    particleColor: p.particleColor.clone(),
    particleMode: p.particleMode,
  };
}

/** Frame-rate-independent lerp factor for a given smoothing rate k. */
export function damp(current: number, target: number, k: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-k * dt));
}

/**
 * Bend a point downward to simulate branch droop. Points higher up the tree
 * (larger y fraction) bend more, so the canopy sags when unhealthy. Rotates the
 * point around the world X axis at the tree base.
 */
export function bendPoint(
  p: Vector3,
  droop: number,
  height: number,
  out: Vector3,
): Vector3 {
  if (droop < 1e-4 || height < 1e-4) return out.copy(p);
  const frac = Math.min(1, Math.max(0, p.y / height));
  const angle = -droop * frac; // negative → tip forward/down
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Rotate around X axis: y,z change.
  out.set(p.x, p.y * cos - p.z * sin, p.y * sin + p.z * cos);
  return out;
}
