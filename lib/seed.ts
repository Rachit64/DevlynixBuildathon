/**
 * Deterministic seeding utilities for the procedural health tree.
 *
 * The tree's *skeleton* (branch layout, leaf anchors) is generated from a seed
 * derived from the scan target, so re-scanning the same URL/repo always grows
 * the same silhouette — only its health (foliage, blooms, color) changes with
 * the score. See lib/treeGeometry.ts and lib/treeHealth.ts.
 */

/** FNV-1a-ish string hash → unsigned 32-bit integer seed. */
export function hashStringToSeed(input: string): number {
  let hash = 0x811c9dc5; // FNV offset basis
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    // FNV prime multiply, kept in 32-bit range via Math.imul.
    hash = Math.imul(hash, 0x01000193);
  }
  // Force unsigned.
  return hash >>> 0;
}

/**
 * mulberry32 — tiny, fast, well-distributed seeded PRNG.
 * Returns a function producing floats in [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Convenience: a seeded PRNG directly from a target string. */
export function rngForTarget(target: string): () => number {
  return mulberry32(hashStringToSeed(target));
}
