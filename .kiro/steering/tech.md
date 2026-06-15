# Tech Steering — Stack, Conventions, Commands

## Stack
- **Next.js 16** (App Router) + **React 19** + **TypeScript 5.7** — single
  full-stack app. API route handlers orchestrate scans natively.
- **Tailwind CSS v4** (PostCSS plugin, `@theme` tokens in `app/globals.css`).
  `tailwindcss` and `@tailwindcss/postcss` MUST be the same version (4.3.1) —
  a mismatch breaks the build with a cryptic `Missing field negated` error.
- **Native TypeScript Scanners**: Implemented in `lib/scanners/` using native Node.js
  features (like the `tls` module for handshakes and global `fetch` for HTTP queries).
- **OSV.dev** API for dependency vulnerabilities (free, no API key).
- **React Three Fiber** (`@react-three/fiber`, `@react-three/drei`, `three`) for
  the 3D health tree. Client-only — loaded via `next/dynamic` `ssr:false`.
- **Recharts v3** for the severity-breakdown donut (`SeverityPieChart`). Client
  component; resolves `--color-sev-*` tokens via `getComputedStyle` (Recharts
  needs literal colors, not CSS vars), with hex fallbacks for first paint.
- **Glassmorphism**: the `.glass-card` utility + ambient `body::before` backdrop
  live in `app/globals.css`; cards are translucent w/ `backdrop-filter` blur and
  hover-elevate. Layout is full-screen (`max-w-7xl`, 3-col bento at `xl`). All
  motion gated behind `prefers-reduced-motion`.

## Orchestration & Scanning
- Node calls the scanning functions inside `lib/scanners/` from `lib/scanRunner.ts`.
- `runScan()` triggers parallel checks (headers, XSS, TLS) for URLs, or OSV lookup for repositories.
- `runSimulate()` executes the безопас prober suite on targets.
- Node enriches the output with a computed `risk` (`lib/riskScore.ts`) to
  produce `ScanResult`, the payload returned by `POST /api/scan`.

## Commands
```bash
# web app setup & run
npm install
npm run dev      # http://localhost:3000
npm run build    # production build / typecheck gate
```

## Conventions
- Risk score: `critical=10, high=6, medium=3, low=1, info=0`; penalty mapped onto
  a diminishing curve `100 * (1 - penalty/(penalty+12))` → 0–100; grades
  A≥90 B≥75 C≥60 D≥40 else F. (`lib/riskScore.ts`)
- Each `Finding` carries `category` ∈ {headers, dependencies, xss, transport, tls}
  and `severity`. New checks must set both.
- UI colors come ONLY from `globals.css` `@theme` tokens (light Organic Biophilic:
  mint bg / white surface / forest greens / amber accent / light-tuned severity).
  No inline hex. The 3D tree mirrors these tokens as three.js constants in
  `lib/treeHealth.ts` + `components/tree/Blooms.tsx` (WebGL can't read CSS vars).
- 3D health tree: all appearance is a function of `score` via
  `lib/treeHealth.ts::treeParamsForScore`. The skeleton is seeded & health-
  independent (`lib/treeGeometry.ts` + `lib/seed.ts`). To screenshot/verify in
  headless Chrome: `--headless=new --enable-unsafe-swiftshader` (plain
  `--headless` yields no WebGL context).

## Verification
See `.kiro/steering/structure.md`. Quick check:
`npm run build` must exit 0; `POST /api/scan` returns a graded `ScanResult`.
