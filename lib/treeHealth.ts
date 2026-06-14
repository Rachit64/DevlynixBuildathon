/**
 * Health model for the 3D tree.
 *
 * Maps the 0–100 safety score to a `TreeParams` object. This is the SINGLE
 * source of truth for the tree's appearance — every visual (foliage density,
 * color, blooms, droop, particles) is a continuous function of the score, so
 * the tree transitions smoothly as the score changes.
 *
 * Color constants mirror the Organic Biophilic (light) @theme tokens in
 * app/globals.css. Keep them in sync with that file. Tuned to read beautifully
 * on a crisp white card: lush vivid greens when healthy, warm-but-legible
 * withered tones when sick, soft blooms and sunlit motes.
 */

import { Color } from "three";

// --- Palette (mirror of app/globals.css @theme tokens, tuned for light) ---
const FOREST_BRIGHT = "#22c55e"; // --color-forest-bright (lush leaves)
const FOREST_DIM = "#15803d"; // --color-forest (healthy-but-deep canopy)
const WITHER_BROWN = "#c2722f"; // warm dying foliage (legible on white)
const DEAD_GREY = "#94a3b8"; // muted slate (bare/dead, visible on white)
const BARK_HEALTHY = "#7c5a3a"; // warm living bark
const BARK_DEAD = "#a8a29e"; // greyed/dry bark (light)
const BLOOM_BLUSH = "#f9a8c4"; // soft blossom pink — gentle, not hot
const MOTE_LIGHT = "#fcd34d"; // warm sunlight pollen
const FALLING_LEAF = "#c2722f"; // drifting withered fleck

export type ParticleMode = "falling" | "none" | "motes";

export interface TreeParams {
  /** Normalized, eased health 0..1. */
  health: number;
  /** Fraction of available leaf anchors that are leafed-out, 0..1. */
  leafDensity: number;
  /** Leaf tint: brown(withered) → forest green(lush). */
  leafColor: Color;
  /** Bark tint: greyed(dead) → warm(healthy). */
  barkColor: Color;
  /** Number of blossoms; 0 below the bloom threshold. */
  bloomCount: number;
  /** Branch sag in radians; larger when unhealthy. */
  branchDroop: number;
  /** Sway amplitude in radians; gentle when healthy, ~0 when withered/dead. */
  swayAmplitude: number;
  /** Ambient particle behavior. */
  particleMode: ParticleMode;
  /** Particle tint. */
  particleColor: Color;
}

/** Smoothstep easing for organic-feeling ramps. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Total bloom anchors we allow at full health (tunable). */
export const MAX_BLOOMS = 28;

export function treeParamsForScore(score: number): TreeParams {
  const clamped = Math.min(100, Math.max(0, score));
  const raw = clamped / 100;
  // Ease so mid-range scores still read as visibly stressed.
  const health = smoothstep(0, 1, raw);

  // Foliage fills in across the whole range, accelerating once past ~30%.
  const leafDensity = smoothstep(0.1, 1, raw);

  // Leaf color: dead grey → wither brown → lush green as health climbs.
  const leafColor = new Color();
  if (raw < 0.4) {
    leafColor.lerpColors(
      new Color(DEAD_GREY),
      new Color(WITHER_BROWN),
      smoothstep(0, 0.4, raw),
    );
  } else {
    leafColor.lerpColors(
      new Color(WITHER_BROWN),
      new Color(FOREST_BRIGHT),
      smoothstep(0.4, 1, raw),
    );
  }
  // Deepen toward forest-dim at the very top for a richer canopy.
  if (raw > 0.85) {
    leafColor.lerp(new Color(FOREST_DIM), (raw - 0.85) * 0.4);
  }

  const barkColor = new Color().lerpColors(
    new Color(BARK_DEAD),
    new Color(BARK_HEALTHY),
    health,
  );

  // Blooms begin at score ~60 and ramp to MAX_BLOOMS at 100.
  const bloomT = smoothstep(0.6, 1, raw);
  const bloomCount = Math.round(bloomT * MAX_BLOOMS);

  // Droop: ~25° of sag at zero health → ~0 when fully healthy.
  const branchDroop = lerp(0.44, 0.0, health); // radians (~25° → 0)

  // Sway: stiff/dead at low health, gently alive when healthy.
  const swayAmplitude = lerp(0.0, 0.05, smoothstep(0.2, 1, raw));

  // Particles: falling withered leaves when sick, calm motes when thriving.
  let particleMode: ParticleMode;
  let particleColor: Color;
  if (raw < 0.35) {
    particleMode = "falling";
    particleColor = new Color(FALLING_LEAF);
  } else if (raw > 0.8) {
    particleMode = "motes";
    particleColor = new Color(MOTE_LIGHT);
  } else {
    particleMode = "none";
    particleColor = new Color(FALLING_LEAF);
  }

  return {
    health,
    leafDensity,
    leafColor,
    barkColor,
    bloomCount,
    branchDroop,
    swayAmplitude,
    particleMode,
    particleColor,
  };
}
