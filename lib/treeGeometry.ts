/**
 * Procedural, deterministic tree skeleton generator.
 *
 * Given a scan target string we derive a seeded PRNG (lib/seed.ts) and build a
 * recursive branch structure plus a set of leaf/bloom anchor points. The
 * skeleton is HEALTH-INDEPENDENT: the same target always yields the same shape.
 * Health (from lib/treeHealth.ts) only decides how many anchors become visible
 * leaves/blooms and how they are colored/drooped — so a site looks like "the
 * same tree" whether thriving or dying.
 */

import { Vector3 } from "three";
import { rngForTarget } from "./seed";

export interface BranchSegment {
  start: Vector3;
  end: Vector3;
  radius: number;
  /** Recursion depth (0 = trunk). */
  depth: number;
}

export interface Anchor {
  /** World-space position of the leaf/bloom attachment. */
  position: Vector3;
  /** Outward direction (for billboard/normal orientation). */
  normal: Vector3;
  /** Depth of the branch it sits on (deeper = outer canopy). */
  branchDepth: number;
  /** Stable per-anchor 0..1 value used to threshold leaf/bloom visibility. */
  rank: number;
}

export interface TreeGeometry {
  segments: BranchSegment[];
  anchors: Anchor[];
  /** Bounding height, for camera framing. */
  height: number;
}

const MAX_DEPTH = 5;
const TRUNK_LENGTH = 1.6;
const TRUNK_RADIUS = 0.12;

/**
 * Build the tree recursively. Each branch spawns 2–3 children with randomized
 * pitch/yaw, shrinking length and radius. Leaf anchors are placed on the outer
 * (depth >= 2) branch tips.
 */
export function buildTreeGeometry(target: string): TreeGeometry {
  const rand = rngForTarget(target);
  const segments: BranchSegment[] = [];
  const anchors: Anchor[] = [];
  let maxY = 0;

  const range = (min: number, max: number) => min + rand() * (max - min);

  function grow(
    origin: Vector3,
    direction: Vector3,
    length: number,
    radius: number,
    depth: number,
  ): void {
    const end = origin.clone().addScaledVector(direction, length);
    segments.push({ start: origin.clone(), end: end.clone(), radius, depth });
    maxY = Math.max(maxY, end.y);

    // Outer branches carry leaf/bloom anchors along their length.
    if (depth >= 2) {
      const anchorCount = depth >= 4 ? 7 : 4;
      for (let i = 0; i < anchorCount; i++) {
        const t = (i + 1) / (anchorCount + 1);
        const pos = origin.clone().lerp(end, t);
        // Jitter outward so leaves form a fuller canopy volume, not a line.
        const jitter = new Vector3(
          range(-0.28, 0.28),
          range(-0.2, 0.28),
          range(-0.28, 0.28),
        );
        pos.add(jitter);
        const normal = pos.clone().sub(origin).normalize();
        anchors.push({
          position: pos,
          normal,
          branchDepth: depth,
          rank: rand(),
        });
      }
    }

    if (depth >= MAX_DEPTH) return;

    const childCount = depth === 0 ? 1 : range(2, 3.999) | 0;
    for (let c = 0; c < childCount; c++) {
      // Tilt away from parent direction by a randomized angle.
      const pitch = range(0.25, 0.7) * (depth === 0 ? 0.3 : 1);
      const yaw = range(0, Math.PI * 2);

      // Build a child direction by rotating the parent direction.
      const child = direction.clone();
      // Rotate around a perpendicular axis for pitch, then around Y for yaw.
      const perp = new Vector3(1, 0, 0)
        .applyAxisAngle(new Vector3(0, 1, 0), yaw)
        .normalize();
      child.applyAxisAngle(perp, pitch).normalize();
      // Bias upward a touch so the tree reaches skyward.
      child.y += 0.25;
      child.normalize();

      grow(
        end,
        child,
        length * range(0.62, 0.78),
        radius * 0.68,
        depth + 1,
      );
    }
  }

  grow(
    new Vector3(0, 0, 0),
    new Vector3(0, 1, 0),
    TRUNK_LENGTH,
    TRUNK_RADIUS,
    0,
  );

  return { segments, anchors, height: maxY };
}
