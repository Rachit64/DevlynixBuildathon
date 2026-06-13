# Structure Steering — Directory Map & Ownership

```
dv/
├── plan.md                      # full implementation plan (source of truth for intent)
├── tree_plan.md                 # 3D health-tree feature plan
├── README.md                    # human-facing setup & usage
├── CLAUDE.md                    # agent context file — read this first in a new terminal
├── .kiro/steering/              # steering files (this directory)
│   ├── product.md               # what & why, MVP scope, UX mandate
│   ├── tech.md                  # stack, Node↔Python contract, commands, conventions
│   └── structure.md             # this file
│
├── package.json                 # next/react/tailwind deps + scripts
├── tsconfig.json                # paths: "@/*" → repo root
├── next.config.ts
├── postcss.config.mjs           # Tailwind v4 PostCSS entrypoint
│
├── app/
│   ├── layout.tsx               # root layout, fonts, metadata
│   ├── page.tsx                 # dashboard: ScanInput + states + BentoGrid (client)
│   ├── globals.css              # "Silent Coder" @theme tokens (charcoal/forest/severity)
│   └── api/scan/route.ts        # POST /api/scan: detect → runScan → computeRisk → ScanResult
│
├── components/                  # presentational React (client where needed)
│   ├── ScanInput.tsx            # single input + Scan button (client)
│   ├── BentoGrid.tsx            # lays out RiskScoreCard + CategoryCards + warnings
│   ├── RiskScoreCard.tsx        # hero: grade, score, severity counts + 3D health tree (client)
│   ├── CategoryCard.tsx         # one panel per category, lists findings
│   ├── FindingRow.tsx           # a single finding (title, desc, fix, evidence, ref)
│   ├── SeverityBadge.tsx        # muted severity pill
│   └── tree/                    # 3D "health tree" (React Three Fiber, client-only)
│       ├── HealthTree.tsx       # <Canvas> orchestrator; lerps params→score each frame (default export)
│       ├── TreeScene (in HealthTree) # lighting + group; per-frame param animation
│       ├── TreeMesh.tsx         # instanced trunk/branch cylinders; bark color + sway/droop
│       ├── Foliage.tsx          # instanced leaves; grow/shed + recolor by leafDensity/leafColor
│       ├── Blooms.tsx           # instanced blush blossoms; count = bloomCount (high scores)
│       ├── Particles.tsx        # falling withered flecks (low) / floating motes (high)
│       ├── TreeFallback.tsx     # static grade box when WebGL unavailable
│       ├── TreeErrorBoundary.tsx# catches WebGL errors → shows fallback
│       └── treeShared.ts        # AnimatedParams, damp(), bendPoint() helpers
│
├── lib/                         # Node-side logic + tree math (no React)
│   ├── types.ts                 # Finding/ScannerOutput/ScanResult/Severity/Category + labels
│   ├── detectTarget.ts          # classify input as url vs github repo; owns TargetType
│   ├── riskScore.ts             # computeRisk() + sortBySeverity()
│   ├── scanRunner.ts            # spawn python subprocess, timeout, parse JSON
│   ├── seed.ts                  # hashStringToSeed + mulberry32 (deterministic tree seeding)
│   ├── treeHealth.ts            # treeParamsForScore(score) → TreeParams (single source of truth)
│   └── treeGeometry.ts          # buildTreeGeometry(target): seeded, health-independent skeleton
│
└── scanners/                    # Python scanning logic (stdlib + requests)
    ├── requirements.txt         # requests
    ├── main.py                  # CLI dispatcher; prints ScannerOutput JSON on stdout
    ├── header_scanner.py        # security headers + transport + cookies (url)
    ├── xss_scanner.py           # reflected-XSS probe (url)
    ├── dep_scanner.py           # GitHub manifest fetch + parse (repo)
    ├── osv.py                   # OSV.dev batch client
    └── .venv/                   # local virtualenv (gitignored)
```

## Ownership rules
- **Scan logic** lives in `scanners/` (Python). Node never re-implements checks.
- **Scoring & types** live in `lib/`. The JSON contract is `lib/types.ts` ↔
  `scanners/main.py` docstring — edit both together.
- **Styling tokens** live only in `app/globals.css`. Components reference
  `var(--color-*)`; they never define new bright colors.
- Adding a check = new finding(s) in a `scanners/*.py` module with a `category`
  and `severity`; the UI picks it up automatically via category filtering in
  `BentoGrid.tsx` (add the category to `URL_CATEGORIES`/`REPO_CATEGORIES` if new).
- **3D health tree**: `lib/treeHealth.ts` is the single source of truth — every
  visual is a function of `score`, so tweak appearance there, not in components.
  The skeleton (`lib/treeGeometry.ts`) is health-independent and seeded by target
  (`lib/seed.ts`) so the same target always grows the same silhouette. R3F is
  client-only: `HealthTree` is imported via `next/dynamic` with `ssr:false`.
