# Agent Context — Silent Coder Vulnerability Scanner

> **Read this first.** It's the single onboarding file for any agent picking up
> this project in a fresh terminal. For deeper detail, read the steering files
> in `.kiro/steering/` (`product.md`, `tech.md`, `structure.md`) and `plan.md`.

## What this is
A full-stack **vulnerability scanner dashboard**. Paste a **URL** or a **GitHub
repo** → backend scans it → UI shows a **risk-classified report** (grade A–F +
per-category findings). Defensive, read-only, educational tooling.

## Architecture (one glance)
```
Browser (app/page.tsx)
  └─ POST /api/scan ........................ app/api/scan/route.ts
       ├─ detectTarget() ................... lib/detectTarget.ts   (url vs repo)
       ├─ runScan() spawns Python .......... lib/scanRunner.ts
       │     └─ scanners/main.py --type <url|repo> --target <t>
       │           url  → header_scanner.py + xss_scanner.py + tls_scanner.py
       │           repo → dep_scanner.py → osv.py (OSV.dev)
       │     ↳ prints ScannerOutput JSON on stdout
       └─ computeRisk() .................... lib/riskScore.ts → ScanResult
  └─ renders BentoGrid (client, owns filter state; 3-col bento at xl)
        ├─ RiskScoreCard ................... 3D HEALTH TREE + clickable severity pills
        │     score → lib/treeHealth.ts (params) + lib/treeGeometry.ts (seeded skeleton)
        ├─ SeverityPieChart ................ Recharts donut of risk.counts (by severity)
        ├─ ActionPlan ...................... prioritized remediation checklist
        ├─ FilterBar ....................... category chips + clear
        └─ CategoryCards → FindingRows ..... collapsible (grid-rows animation)
```

The report is **interactive**: `BentoGrid` is a client component that owns the
filter state. Severity pills (in `RiskScoreCard`) and category chips (in
`FilterBar`) narrow which findings render; `FindingRow`s collapse/expand; the
`ActionPlan` card ranks actionable findings into a fix-this-first checklist. All
client-side & pure-derived — no scanner/API/contract/scoring changes.
The Node↔Python contract is `lib/types.ts` ↔ the docstring atop `scanners/main.py`.
**Change both together.**

## 3D health tree (components/tree/)
A procedurally-generated tree inside `RiskScoreCard` visualizes the score: lush &
blooming at high scores, bare & withered at low, transitioning gradually.
- `lib/treeHealth.ts` — `treeParamsForScore(score)` is the **single source of
  truth**; every visual derives from it. Tune appearance here.
- `lib/treeGeometry.ts` + `lib/seed.ts` — deterministic, **health-independent**
  skeleton seeded by target, so the same URL/repo always grows the same shape.
- `components/tree/HealthTree.tsx` — R3F `<Canvas>`, lerps params toward the
  score each frame (smooth transitions). Imported with `next/dynamic`+`ssr:false`.
- Pure-visual feature: no scanner/API/scoring/contract changes. See `tree_plan.md`.

## Glassmorphism UI
Full-screen, frosted-glass card aesthetic on the **light Organic Biophilic**
palette (see Design mandate below).
- `.glass-card` (in `app/globals.css`) is the **single source of truth** for the
  translucent card look (`--color-surface-glass` frosted white + `backdrop-filter`
  blur + soft forest-tinted shadow; hover lifts the card and warms its border).
  Cards use `.glass-card card-rise p-*` instead of the old
  `rounded-xl border bg-[var(--color-surface)]` literal. `card-rise` is the
  fade+rise mount animation; a `.stagger` parent (on the `BentoGrid` container)
  delays each child's entrance ~60ms for a "bloom-in" cascade. All animations are
  gated behind `@media (prefers-reduced-motion: reduce)`.
- `body::before` paints the ambient sunlit light-green radial backdrop the glass
  refracts.
- Layout caps at `max-w-7xl`; `BentoGrid` is `md:grid-cols-2 xl:grid-cols-3`
  (hero/plan/filter span full width via `md:col-span-2 xl:col-span-3`).
- `SeverityPieChart.tsx` — Recharts (`recharts` ^3) donut of `risk.counts` by
  severity; resolves `--color-sev-*` tokens via `getComputedStyle` on mount
  (Recharts needs literal colors), with hardcoded hex fallbacks. Pure-derived,
  no contract change. Empty (no findings) → calm "nothing to chart" state.

## Run it
```bash
# Python scanners (one-time)
python3 -m venv scanners/.venv
scanners/.venv/bin/pip install -r scanners/requirements.txt

# standalone scanner sanity check (must print valid JSON)
scanners/.venv/bin/python scanners/main.py --type url  --target https://example.com
scanners/.venv/bin/python scanners/main.py --type repo --target https://github.com/owner/repo

# web app
npm install
npm run dev      # http://localhost:3000
npm run build    # typecheck + production build gate
```
Optional: set `GITHUB_TOKEN` to raise GitHub API rate limits for repo scans.

## Design mandate ("Silent Coder" — Organic Biophilic, light)
Light, fresh, nature/tree aesthetic: sunlit mint page (`--color-bg #f0fdf4`),
crisp white cards, deep **forest-green** primary, and a warm **amber accent**
(`--color-accent #d97706`) reserved for the single primary CTA (the Scan button).
Rounded/organic shapes, soft forest-tinted shadows, WCAG-AA contrast. All colors
come from `@theme` tokens in `app/globals.css` — use `var(--color-*)`, never
hardcode hex (one deliberate exception: the 3D tree's three.js material colors,
which mirror these tokens in `lib/treeHealth.ts` + `components/tree/Blooms.tsx`
since WebGL can't read CSS vars — keep them in sync if you retheme).

## Gotchas
- `tailwindcss` and `@tailwindcss/postcss` must be the **same version** (4.3.1).
  A mismatch fails the build with `Missing field negated on ScannerOptions.sources`.
- `TargetType` is exported from `lib/detectTarget.ts`, not `lib/types.ts`.
- Scanners must keep **stdout = clean JSON**; everything else goes to stderr.
  Network/parse errors become `warnings`, never exceptions to stdout.
- R3F is client-only — `HealthTree` MUST be `next/dynamic` with `ssr:false`, and
  `RiskScoreCard` is `"use client"`. To screenshot the tree in headless Chrome
  use `--headless=new --enable-unsafe-swiftshader` (plain `--headless`/
  `--use-gl=swiftshader` gives no WebGL context).
- Recharts can't read CSS vars — `SeverityPieChart` resolves `--color-sev-*` via
  `getComputedStyle` in a `useEffect` (client-only) with hex fallbacks for the
  first paint. It's `"use client"`. Keep severity colors defined only in the
  `@theme` tokens; the fallback hexes in the component must mirror them.
- **Vercel deployment**: The build process runs `pip3 install --target scanners -r scanners/requirements.txt` to install dependencies in the `scanners` directory. `next.config.ts` uses `outputFileTracingIncludes` to ensure this directory is packaged for the serverless route handlers. Do not check target-installed libraries (e.g. `requests`) into Git; they are generated during the Vercel build phase.

## Current status
MVP + 3D health tree + light Organic-Biophilic glass UI complete and verified
end-to-end: URL + repo scans work through the API, build passes, the report
renders full-screen on the light green theme with frosted glass cards
(hover-elevate, staggered bloom-in), an amber Scan CTA, animated pills/chips, a
Recharts severity donut, and the 3D tree relit to read on white (verified via
headless-Chrome screenshots). Edge cases (invalid input, unreachable host, no
manifest, no WebGL, no findings) degrade gracefully. See `plan.md` /
`tree_plan.md` for task breakdowns.

---

## ⚠️ Standing rule — keep docs in sync
**After every code change, update the affected docs in the same change:**
`plan.md`, `.kiro/steering/*.md`, and this `CLAUDE.md`. The steering files and
this context file are how the next agent gets oriented — stale docs are worse
than none. When you add/rename a file, change the contract, or alter the build,
reflect it here before you finish.
