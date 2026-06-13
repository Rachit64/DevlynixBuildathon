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
       │           url  → header_scanner.py + xss_scanner.py
       │           repo → dep_scanner.py → osv.py (OSV.dev)
       │     ↳ prints ScannerOutput JSON on stdout
       └─ computeRisk() .................... lib/riskScore.ts → ScanResult
  └─ renders BentoGrid → RiskScoreCard + CategoryCards
        └─ RiskScoreCard hosts the 3D HEALTH TREE (components/tree/, R3F)
             score → lib/treeHealth.ts (params) + lib/treeGeometry.ts (seeded skeleton)
```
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

## Design mandate ("Silent Coder")
Charcoal backgrounds, subtle forest-green accents, Bento-grid layout, **no neon**.
All colors come from `@theme` tokens in `app/globals.css` — use `var(--color-*)`,
never hardcode bright hex.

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

## Current status
MVP + 3D health tree complete and verified end-to-end: URL + repo scans work
through the API, build passes, the tree renders in the real card and varies
correctly across scores (verified via headless-Chrome screenshots). Edge cases
(invalid input, unreachable host, no manifest, no WebGL) degrade gracefully.
See `plan.md` / `tree_plan.md` for task breakdowns.

---

## ⚠️ Standing rule — keep docs in sync
**After every code change, update the affected docs in the same change:**
`plan.md`, `.kiro/steering/*.md`, and this `CLAUDE.md`. The steering files and
this context file are how the next agent gets oriented — stale docs are worse
than none. When you add/rename a file, change the contract, or alter the build,
reflect it here before you finish.
