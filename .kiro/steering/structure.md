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
│   ├── globals.css              # Organic Biophilic @theme tokens (light: mint/white/forest/amber/severity) + .glass-card/.stagger
│   └── api/scan/route.ts        # POST /api/scan: detect → runScan → computeRisk → ScanResult
│
├── components/                  # presentational React (client where needed)
│   ├── ScanInput.tsx            # single input + Scan button (client)
│   ├── BentoGrid.tsx            # CLIENT: owns filter state; 3-col bento (xl); lays out score card, pie, action plan, filter bar, category cards, warnings
│   ├── RiskScoreCard.tsx        # hero: grade, score, 3D tree + clickable severity-filter pills (client)
│   ├── SeverityPieChart.tsx     # CLIENT: Recharts donut of risk.counts by severity; resolves --color-sev-* via getComputedStyle
│   ├── ActionPlan.tsx           # prioritized remediation checklist (info excluded, severity-sorted, numbered)
│   ├── FilterBar.tsx            # category filter chips + clear-filters affordance
│   ├── CategoryCard.tsx         # one panel per category, lists findings (filtered by parent)
│   ├── FindingRow.tsx           # CLIENT: collapsible finding (grid-rows animation; title/desc/fix/evidence/ref)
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
    ├── tls_scanner.py           # TLS cert inspection — expiry/trust/host/protocol (url)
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
- **Glassmorphism / light theme**: the `.glass-card` class (frosted-white surface
  + blur + forest-tinted shadow + hover-elevate), the `card-rise` mount animation,
  the `.stagger` parent (cascades children's entrance), and the ambient sunlit
  `body::before` backdrop all live in `app/globals.css` — tune the whole light
  Organic-Biophilic look there, not per component. Cards apply
  `glass-card card-rise p-*`; the amber `--color-accent` is reserved for the one
  primary CTA. Motion is disabled under `prefers-reduced-motion`. Severity pie
  data is `risk.counts` (pure-derived).
- Adding a check = new finding(s) in a `scanners/*.py` module with a `category`
  and `severity`; the UI picks it up automatically via category filtering in
  `BentoGrid.tsx` (add the category to `URL_CATEGORIES`/`REPO_CATEGORIES` if new).
  It also flows into `ActionPlan` automatically (any non-`info` finding).
- **Report interactivity** is client-side and pure-derived: `BentoGrid` owns the
  severity + category filter state and passes filtered findings down. `ActionPlan`
  and the collapsible `FindingRow` derive everything from `Finding` — no scanner,
  API, contract, or scoring changes are needed to extend them.
- **3D health tree**: `lib/treeHealth.ts` is the single source of truth — every
  visual is a function of `score`, so tweak appearance there, not in components.
  The skeleton (`lib/treeGeometry.ts`) is health-independent and seeded by target
  (`lib/seed.ts`) so the same target always grows the same silhouette. R3F is
  client-only: `HealthTree` is imported via `next/dynamic` with `ssr:false`.
