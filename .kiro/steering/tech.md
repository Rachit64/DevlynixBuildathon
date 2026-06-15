# Tech Steering — Stack, Conventions, Commands

## Stack
- **Next.js 15** (App Router) + **React 19** + **TypeScript 5.7** — single
  full-stack app. API route handlers orchestrate scans.
- **Tailwind CSS v4** (PostCSS plugin, `@theme` tokens in `app/globals.css`).
  `tailwindcss` and `@tailwindcss/postcss` MUST be the same version (4.3.1) —
  a mismatch breaks the build with a cryptic `Missing field negated` error.
- **Python 3** scanners, spawned as subprocesses by Node. Only stdlib + `requests`.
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

## Node ↔ Python contract
- Node spawns `scanners/main.py --type <url|repo> --target <target>` from the
  `scanners/` cwd (see `lib/scanRunner.ts`).
- Python prints **exactly one JSON object** (`ScannerOutput`) on **stdout**.
  Diagnostics go to **stderr**. stdout must stay clean JSON.
- The JSON shape is defined in `lib/types.ts` and mirrored in the docstring at
  the top of `scanners/main.py`. **Change both together.**
- Node enriches `ScannerOutput` with a computed `risk` (`lib/riskScore.ts`) to
  produce `ScanResult`, the payload returned by `POST /api/scan`.

## Python environment
- Virtualenv lives at `scanners/.venv`. `lib/scanRunner.ts` prefers
  `scanners/.venv/bin/python`, falling back to `$PYTHON_BIN` or `python3`.
- Optional `GITHUB_TOKEN` env var raises the GitHub API rate limit for repo scans.
- **Vercel Serverless Function Support**:
  - The build script runs `pip3 install --target scanners -r scanners/requirements.txt` to install dependencies directly into the `scanners/` directory so they are packaged into the serverless function bundle.
  - `next.config.ts` includes `outputFileTracingIncludes` to ensure the dynamically-invoked `scanners/` folder is bundled by Next.js trace optimizer for `/api/scan` and `/api/simulate` routes.

## Commands
```bash
# one-time Python setup
python3 -m venv scanners/.venv
scanners/.venv/bin/pip install -r scanners/requirements.txt

# run a scanner standalone (prints JSON)
scanners/.venv/bin/python scanners/main.py --type url  --target https://example.com
scanners/.venv/bin/python scanners/main.py --type repo --target https://github.com/owner/repo

# web app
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
- Scanners must never raise to stdout — network/parse failures become `warnings`
  so a report is always produced.

## Verification
See `.kiro/steering/structure.md` and the plan's verification section. Quick check:
`npm run build` must exit 0; the two standalone scanner commands above must emit
valid JSON; `POST /api/scan` returns a graded `ScanResult`.
