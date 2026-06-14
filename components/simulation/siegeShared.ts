/**
 * Shared types, palette, helpers, and tunables for the orbital-siege scene.
 *
 * This is the single source of truth for the siege visualization (analogous to
 * lib/treeHealth.ts + components/tree/treeShared.ts for the health tree). Every
 * siege component imports from here so colors, geometry constants, and easing
 * stay consistent.
 *
 * WebGL can't read CSS vars, so the palette below mirrors the @theme tokens in
 * app/globals.css as literal hexes — keep them in sync with that file (and with
 * VERDICT_HEX in lib/simulateTypes.ts).
 */

import { Vector3 } from "three";
import type { Severity, Verdict } from "@/lib/simulateTypes";

export type { Verdict };

/** Scene lifecycle. The page may emit more states; it maps them onto these. */
export type SimPhase = "idle" | "scanning" | "resolving" | "complete";

/** Minimal attack shape the scene consumes (subset of AttackResult). */
export interface SimAttack {
  id: string;
  label: string;
  attackClass: string;
  verdict: Verdict;
  severity: Severity;
}

// --- Palette (mirror of app/globals.css @theme tokens, light Organic Biophilic) ---
export const FOREST = "#15803d";
export const FOREST_DIM = "#059669";
export const FOREST_BRIGHT = "#22c55e";
export const ACCENT = "#d97706";
export const BG_GLOW = "#f0fdf4";
export const SHIELD_TINT = "#22c55e";

export const SEV: Record<Severity, string> = {
  critical: "#dc2626",
  high: "#ea580c",
  medium: "#ca8a04",
  low: "#16a34a",
  info: "#64748b",
};

/** Verdict → hex. Mirrors VERDICT_HEX in lib/simulateTypes.ts. */
export function verdictColor(v: Verdict): string {
  if (v === "defended") return FOREST_BRIGHT;
  if (v === "inconclusive") return ACCENT;
  return SEV.critical; // vulnerable
}

export function severityColor(s: Severity): string {
  return SEV[s] ?? SEV.info;
}

/**
 * Beam tint: a vulnerable beam pierces in its severity color (deep red for
 * critical, orange-red for high…), otherwise it takes the verdict color
 * (green deflect / amber glance).
 */
export function beamColor(a: SimAttack): string {
  return a.verdict === "vulnerable" ? severityColor(a.severity) : verdictColor(a.verdict);
}

// --- Tunable geometry / timing constants ---
export const ORBIT_RADIUS = 6;
export const TARGET_RADIUS = 1.4;
export const SHIELD_RADIUS = 2.0;
export const BEAM_STAGGER_MS = 700;
export const BEAM_TRAVEL_MS = 900;
export const IMPACT_MS = 850;
export const MOTE_COUNT = 80;
export const RING_POOL = 6;

/** Frame-rate-independent lerp factor for a smoothing rate k (copy of treeShared.damp). */
export function damp(current: number, target: number, k: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-k * dt));
}

export interface OrbitSlot {
  /** Azimuth around Y. */
  theta: number;
  /** Polar angle from +Y. */
  phi: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~2.39996

/**
 * Distribute `total` beam origins evenly over a sphere via the Fibonacci /
 * golden-angle spiral so origins never overlap regardless of probe count.
 */
export function orbitSlot(index: number, total: number): OrbitSlot {
  const n = Math.max(1, total);
  // y from ~+0.9..-0.9 (avoid exact poles so beams don't stack on the axis).
  const y = n === 1 ? 0 : (1 - (index / (n - 1)) * 2) * 0.9;
  const phi = Math.acos(Math.min(1, Math.max(-1, y)));
  const theta = GOLDEN_ANGLE * index;
  return { theta, phi };
}

/** Convert an OrbitSlot at the given radius into a world position (writes `out`). */
export function slotToPosition(slot: OrbitSlot, radius: number, out: Vector3): Vector3 {
  const sinPhi = Math.sin(slot.phi);
  return out.set(
    radius * sinPhi * Math.cos(slot.theta),
    radius * Math.cos(slot.phi),
    radius * sinPhi * Math.sin(slot.theta),
  );
}
