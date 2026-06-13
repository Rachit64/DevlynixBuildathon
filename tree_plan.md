# 3D Health Tree — Implementation Plan

## Context

The vulnerability scanner dashboard currently shows risk as a numeric score + letter grade in `RiskScoreCard.tsx`. The user wants a **3D "tree of health"** as the emotional centerpiece: a procedurally-generated tree that is **lush, blooming, and full of life at high scores** and **sparse, withered, and bare at low scores**, transitioning **gradually and continuously** with the 0–100 safety score.

This is a pure **frontend/visual** addition — no scanner, API, scoring, or contract changes. The score already exists on `result.risk.score` (0–100); the tree is a new way to *render* it.

**Deliverable note:** This plan is also to be written to `tree_plan.md` in the project root (step 1 below) so it lives alongside the code, per the project's standing doc-sync rule.

### Decisions (from clarifying questions)
- **Procedural geometry** — recursive branching driven by score; no external 3D assets.
- **Health cues = combine three**: (1) foliage density & color, (2) blooming flowers, (3) particles (falling withered leaves at low score → gentle floating motes at high score). *(Posture/sway is included as natural polish but the three above are the required signals.)*
- **Placement = hero inside `RiskScoreCard`** — the 3D tree replaces the static grade box as the card's centerpiece; score/grade/severity counts stay beside it.
- **Seeded by target** — the same URL/repo always grows the same tree silhouette; only its health varies with score.

---

## Tech (already installed — verified in package.json)
- `three` ^0.184, `@react-three/fiber` ^9.6, `@react-three/drei` ^10.7, `@types/three`.
- No new dependencies needed.
- **Palette constraint ("Silent Coder"):** every color must come from the `@theme` tokens in `app/globals.css` (charcoal/forest/muted-severity). **No neon.** Blooms use a *muted* blush, not hot pink. Health green interpolates between `--color-forest-dim` and `--color-forest-bright`; withered tones reuse `--color-sev-high`/`--color-sev-info` browns.

---

## Health model — one number drives everything

Create `lib/treeHealth.ts`: a pure module mapping `score` (0–100) → a `TreeParams` object. This is the single source of truth so every visual is a continuous function of score (smooth transitions guaranteed).

```ts
// normalized health h = score/100, eased for nicer feel
export interface TreeParams {
  health: number;          // 0..1
  leafDensity: number;     // 0..1  → # of leaves / opacity
  leafColor: THREE.Color;  // brown(withered) → forest green(lush), lerped
  bloomCount: number;      // 0 at h<~0.6, ramps up toward h=1
  branchDroop: number;     // radians; high at low health (sag), ~0 when healthy
  swayAmplitude: number;   // gentle when healthy, stiff/none when withered
  barenessCutoff: number;  // fraction of leaves hidden at low health
  particleMode: "falling" | "none" | "motes";
  particleColor: THREE.Color;
}
export function treeParamsForScore(score: number): TreeParams { ... }
```

Color helpers reuse `THREE.Color.lerpColors`. The hex values are read once from the token palette (mirrored as constants here with a comment pointing back to `globals.css` so they stay aligned).

Thresholds (tunable): blooms begin ~score 60 and peak at 100; particle mode = `falling` below ~35, `none` mid, `motes` above ~80; droop interpolates 0→~25° as score 100→0.

---

## Geometry — procedural & seeded

Create `lib/treeGeometry.ts`: a **deterministic** generator.
- A small seeded PRNG (mulberry32) seeded from a hash of `result.target` — same target ⇒ same skeleton. Seed derivation isolated in `lib/seed.ts` (`hashStringToSeed(target)`).
- Recursive branch builder: returns a flat list of branch segments `{ start, end, radius, depth }` and candidate leaf/bloom anchor points `{ position, normal, branchDepth }`. **Skeleton is health-independent** — health only decides how many anchors become visible leaves/blooms and their color/droop. This is what makes "same tree, different health" work.
- Keep branch count modest (depth ≤ 5, ~150–400 segments) for performance.

---

## Components (new) — `components/tree/`

1. **`HealthTree.tsx`** (`"use client"`) — the R3F `<Canvas>` wrapper.
   - Props: `score: number`, `target: string`.
   - Sets up camera, low-key lighting (soft hemisphere + a single directional key, all dim to honor the calm aesthetic), `bg` transparent so the card surface shows through.
   - Memoizes geometry from `treeGeometry(seed)` (recompute only when `target` changes) and params from `treeParamsForScore(score)`.
   - Renders `<TreeMesh>`, `<Foliage>`, `<Blooms>`, `<Particles>`.
   - Guards: `<Canvas frameloop="demand">`-aware; respects `prefers-reduced-motion` (freeze sway/particles); `dpr={[1,2]}`.

2. **`TreeMesh.tsx`** — trunk + branches. Instanced cylinders (or `MeshLine`-style tubes) from the segment list. Bark color from a dim `--color-surface-2`/brown lerp by health (healthy = richer, withered = grey). Gentle sway via per-frame vertex/group rotation scaled by `swayAmplitude`.

3. **`Foliage.tsx`** — `THREE.InstancedMesh` of leaf billboards/planes at anchor points. Visible count = `floor(anchors * leafDensity)`; per-instance color jittered around `leafColor`; opacity eased. **Animate count/color by lerping toward target each frame** (not instant) so a re-scan visibly grows/sheds — the "gradual transition" requirement.

4. **`Blooms.tsx`** — instanced small blossom sprites at a subset of anchors, count = `bloomCount`, muted blush color, scale springs in from 0. Hidden entirely at low score.

5. **`Particles.tsx`** — a `<Points>` system. `falling` mode: withered leaf flecks drifting down (low health). `motes` mode: slow up-floating light pollen (high health). Color from `particleColor`. Density low to stay calm.

6. **`TreeFallback.tsx`** — a lightweight non-WebGL fallback (the existing static grade box markup) shown when WebGL is unavailable or on SSR before hydration, via dynamic import.

### Smooth transition strategy
`HealthTree` holds an internal `animatedParams` ref and each frame `lerp`s it toward `treeParamsForScore(score)` (rate ~`1 - exp(-dt*k)`). So even a jump from score 20→90 plays as the tree visibly blooming over ~1–2s rather than snapping. This satisfies "transition gradually with score."

---

## Integration — `RiskScoreCard.tsx` (the only existing file changed)

- Replace the static `<div>` grade box (lines ~44–53) with the tree as the card centerpiece. Keep the numeric score, `/100`, grade letter, and the severity-count row exactly as-is beside/below it.
- The tree gets a fixed-height responsive container (e.g. `h-48 sm:h-56`) so the bento layout stays stable.
- Pass `score={risk.score}` and `target={target}` (already props of the card).
- **Dynamic import** `HealthTree` with `next/dynamic` and `ssr:false` (R3F is client-only), with `TreeFallback` as the loading/placeholder. This keeps the card SSR-safe and avoids hydration errors.
- Grade letter color logic (`GRADE_COLOR`) stays; it visually rhymes with the tree's health hue.

No changes to `BentoGrid.tsx`, `page.tsx`, `lib/types.ts`, scanners, or the API — the tree reads the score that already flows through.

---

## Files

**New**
- `tree_plan.md` (project root) — copy of this plan (step 1).
- `lib/seed.ts` — `hashStringToSeed`, `mulberry32`.
- `lib/treeHealth.ts` — `TreeParams`, `treeParamsForScore(score)`.
- `lib/treeGeometry.ts` — seeded recursive branch/anchor generator.
- `components/tree/HealthTree.tsx` — R3F canvas orchestrator.
- `components/tree/TreeMesh.tsx`, `Foliage.tsx`, `Blooms.tsx`, `Particles.tsx`, `TreeFallback.tsx`.

**Modified**
- `components/RiskScoreCard.tsx` — swap grade box → `<HealthTree>` (dynamic, ssr:false).
- Docs (standing rule): `CLAUDE.md`, `.kiro/steering/product.md` (UX), `.kiro/steering/structure.md` (new files), `plan.md`/`tree_plan.md`.

---

## Verification (end-to-end)

1. `npm run build` exits 0 (typecheck gate; confirm no SSR/WebGL import errors — `HealthTree` must be `ssr:false`).
2. `npm run dev`, then:
   - Scan a **clean-ish URL** (high score, e.g. a site with good headers) → tree is **green, full, blooming**, gentle motes, upright.
   - Scan **lodash repo** (score ~17, grade F from last session) → tree is **sparse, brown, drooping, bare**, shedding leaves, no blooms.
   - Scan a **mid** target → partial foliage, few/no blooms — visibly in-between.
   - Re-scan the **same target** twice → identical tree silhouette (seed determinism); only health matches the score.
   - Watch a high-vs-low transition → foliage/blooms **grow or shed gradually** (~1–2s), not instantly.
3. Aesthetic check: charcoal card background, muted forest greens, **no neon**; blush blooms are soft. Confirm against `globals.css` tokens.
4. `prefers-reduced-motion: reduce` → sway/particles freeze, tree still renders statically.
5. Performance: smooth on a normal laptop; canvas confined to the card, `dpr` capped, geometry memoized per-target.
6. Fallback: temporarily disable WebGL (or rely on `TreeFallback`) → static grade box shows, no crash.
