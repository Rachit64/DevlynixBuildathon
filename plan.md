# Lightweight Vulnerability Scanner Dashboard — Implementation Plan

## Context

Developers frequently push code without checking basic security misconfigurations. This project builds an **automated web scanner dashboard**: a user pastes a **URL** or a **GitHub repo link**, the backend scans it, and the UI renders a clean, visually-appealing **risk classification report**.

The build is greenfield — `/Users/ravrdd/Desktop/dv` is empty. Tooling present: Node v24.16.0, npm 11.13.0, Python 3.14.5.

**Decided approach (from clarifying questions):**
- **Next.js full-stack** (App Router) — one app, API route handlers orchestrate scans.
- **Both scan targets**: live URLs *and* GitHub repos.
- **Python scanners** — Node API routes spawn Python subprocesses that do the actual scanning and emit JSON.
- **OSV.dev API** for dependency vulnerability data (free, no key).

Beyond the app, the user wants durable agent-onboarding artifacts: a `plan.md`, **steering files** (Kiro-style), and an **agent context file** so a fresh terminal agent gets full context by reading one file. All of these must be **kept up to date after every code change**.

---

## Global UI/UX Mandate — "Silent Coder" aesthetic

Applies to the entire interface:
- **Deep charcoal backgrounds**, **subtle forest-green highlights**.
- Clean, modern **Bento-grid** layout.
- **No neon / no hyper-bright colors.**

Concrete token palette (defined once in `globals.css` / Tailwind theme):

| Token | Hex | Use |
|---|---|---|
| `bg` | `#0E1110` | page background |
| `surface` | `#161A18` | cards |
| `surface-2` | `#1C211E` | nested panels |
| `border` | `#262C28` | hairlines |
| `text` | `#E3E7E4` | primary text |
| `muted` | `#8A938C` | secondary text |
| `forest` | `#3F6B4E` | primary accent |
| `forest-dim` | `#2C4A37` | accent fill / hover |
| `forest-bright` | `#5C9670` | accent text (still muted, not neon) |

Severity colors (all muted, never neon):
`critical #B5524C` · `high #BE7B45` · `medium #BFA13A` · `low #4F8A65` · `info #6B7470`.

---

## Architecture

```
Browser (React/Bento UI)
   └── POST /api/scan { target }
         └── lib/scanRunner.ts  → spawn Python: scanners/main.py --target <t> --type <url|repo>
                 ├── url  → header_scanner.py + xss_scanner.py + tls_scanner.py
                 └── repo → dep_scanner.py → osv.py (OSV.dev batch query)
         └── lib/riskScore.ts aggregates findings → overall score + severity buckets
   └── renders RiskScoreCard + BentoGrid of FindingCards
```

Node owns HTTP, validation, orchestration, and scoring. Python owns the scanning logic and returns a single JSON document on stdout. The contract between them is a typed JSON shape (`lib/types.ts` mirrored by a docstring in `main.py`).

---

## Proposed file structure

```
dv/
├── plan.md                      # copy of this plan (project-local)
├── README.md
├── CLAUDE.md                    # AGENT CONTEXT FILE (auto-loaded by Claude Code)
├── .kiro/steering/              # STEERING FILES (Kiro convention)
│   ├── product.md               # what we're building & why
│   ├── tech.md                  # stack, commands, conventions
│   └── structure.md             # directory map & ownership
├── package.json
├── tsconfig.json
├── next.config.ts
├── postcss.config.mjs
├── app/
│   ├── layout.tsx
│   ├── page.tsx                 # dashboard shell
│   ├── globals.css              # Silent Coder tokens + Tailwind v4 @theme
│   └── api/scan/route.ts        # POST handler → scanRunner
├── components/
│   ├── ScanInput.tsx            # single input, auto-detects URL vs GitHub
│   ├── RiskScoreCard.tsx        # large overall-risk hero card
│   ├── BentoGrid.tsx            # responsive bento layout
│   ├── CategoryCard.tsx         # headers / deps / xss / tls panels
│   ├── FindingRow.tsx           # one finding line
│   └── SeverityBadge.tsx
├── lib/
│   ├── types.ts                 # Finding, ScanResult, Severity, Category
│   ├── scanRunner.ts            # spawn python, parse JSON, timeout guard
│   ├── riskScore.ts             # weighted aggregate → 0–100 + grade
│   └── detectTarget.ts          # url vs github-repo classifier
└── scanners/
    ├── requirements.txt         # requests
    ├── main.py                  # dispatcher / CLI entrypoint, prints JSON
    ├── header_scanner.py        # security headers + cookie flags + transport
    ├── xss_scanner.py           # reflected-param probe with benign payloads
    ├── tls_scanner.py           # TLS cert inspection (expiry/trust/host/proto)
    ├── dep_scanner.py           # parse package.json / requirements.txt
    └── osv.py                   # OSV.dev batch query client
```

---

## Scanner detail

### URL scan (`header_scanner.py`, `xss_scanner.py`, `tls_scanner.py`)
- **Security headers**: presence/quality of CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy. Missing/weak → finding with severity.
- **Transport**: HTTP→HTTPS redirect, HTTPS reachable, HSTS max-age sanity.
- **Cookies**: `Secure`, `HttpOnly`, `SameSite` flags on `Set-Cookie`.
- **TLS certificate** (`tls_scanner.py`, `tls` category): one read-only handshake (stdlib `ssl`/`socket`, no deps) inspecting the leaf cert + negotiated protocol. Flags expiry (expired/≤14d/≤30d), trust failures (self-signed, untrusted chain), hostname mismatch, and obsolete protocols (TLSv1.1 and below). Healthy certs yield a reassuring info finding; unreachable/plain-HTTP hosts degrade to warnings.
- **Basic XSS probe**: for URLs with query params, reflect a unique benign marker (e.g. `dvXSS<random>`) and detect unescaped reflection in the response body. **Non-destructive, GET-only, single host, hard request cap.** Clearly labeled "basic heuristic, not a full scan."

### GitHub repo scan (`dep_scanner.py`, `osv.py`)
- Resolve owner/repo, fetch manifests via **GitHub raw/contents API** (unauthenticated; optional `GITHUB_TOKEN` env to raise rate limit): `package.json`, `package-lock.json`, `requirements.txt`.
- Parse direct dependencies + versions.
- **OSV.dev** `POST /v1/querybatch` with `{package, ecosystem, version}` → map known vulns to findings (id, summary, severity).
- Flag unpinned/range versions as informational.

### Safety constraints (baked into scanners)
- Per-scan **timeout** (Node kills the subprocess) and **request count cap**.
- Only scans the **user-supplied host/repo** — no crawling, no following off-host links.
- Benign, read-only probes only. This is a defensive/educational tool for scanning *your own* targets.

---

## Risk classification (`lib/riskScore.ts`)
- Each finding carries a `severity` and `category`.
- Weighted score (critical=10, high=6, medium=3, low=1) → normalized **0–100** + letter grade **A–F**.
- `RiskScoreCard` shows grade, score, and counts per severity; `BentoGrid` shows one `CategoryCard` per category (Headers, Dependencies, XSS, Transport/Cookies), each listing its `FindingRow`s.

---

## Steering files & agent context (the persistence requirement)

**`.kiro/steering/product.md`** — problem statement, target user, MVP scope, "Silent Coder" UX mandate.
**`.kiro/steering/tech.md`** — Next.js + Python stack, the Node↔Python JSON contract, OSV.dev usage, dev/build/run commands, coding conventions, the muted-palette rule.
**`.kiro/steering/structure.md`** — annotated directory map and what each module owns.

**`CLAUDE.md`** (agent context file) — concise onboarding: one-paragraph product summary, how to run (`npm run dev`, Python venv + `pip install -r scanners/requirements.txt`), the architecture diagram, pointers to the steering files, and a **standing rule**: *"After every code change, update `plan.md`, `.kiro/steering/*`, and this file to reflect the new state."* This makes a fresh terminal agent productive from one read. (`CLAUDE.md` is auto-loaded by Claude Code; it doubles as the generic agent context — an `AGENTS.md` symlink/pointer can be added if desired.)

> Note on "update after **every** code change": within a single session the agent will edit these files alongside code changes. To enforce it *automatically* across sessions would require a Stop/PostToolUse **hook** in `.claude/settings.json` — out of scope for this plan, but I can wire it up separately if you want true automation rather than discipline.

---

## Build sequence (implementation order)

1. **Scaffold**: `package.json`, Next.js (App Router) + TypeScript + Tailwind v4, `tsconfig`, configs.
2. **Design system**: `globals.css` Silent Coder tokens, base layout, fonts (mono + clean sans).
3. **Types & contract**: `lib/types.ts`, `lib/detectTarget.ts`, `lib/riskScore.ts`.
4. **Python scanners**: `main.py` dispatcher → `header_scanner.py`, `xss_scanner.py`, `dep_scanner.py`, `osv.py`; `requirements.txt`.
5. **Orchestration**: `lib/scanRunner.ts` (spawn + timeout + JSON parse), `app/api/scan/route.ts`.
6. **UI**: `ScanInput`, `RiskScoreCard`, `BentoGrid`, `CategoryCard`, `FindingRow`, `SeverityBadge`; wire to `/api/scan` with loading/error states.
7. **Docs/steering**: write `plan.md`, `.kiro/steering/*`, `CLAUDE.md`, `README.md`.
8. Keep step 7 artifacts updated as steps 1–6 evolve.

---

## Verification (end-to-end)

- `pip install -r scanners/requirements.txt` then run a scanner standalone:
  `python scanners/main.py --type url --target https://example.com` → valid JSON on stdout.
  `python scanners/main.py --type repo --target https://github.com/<owner>/<repo>` → deps + OSV findings.
- `npm run dev`, open the dashboard:
  - Scan a URL known to lack security headers → headers/TLS findings populate, grade reflects them.
  - Scan a GitHub repo with an old `package.json` → dependency vulns from OSV appear.
  - Confirm UI: charcoal bg, forest-green accents, bento layout, **no neon**; loading + error states behave.
- Edge cases: invalid input, unreachable host, repo with no manifests, OSV/GitHub rate-limit → graceful finding/empty states, never a crash.
- Confirm `CLAUDE.md` + steering files exist and accurately describe the final structure.

---

## Interactive report + action plan (added)

The report presentation layer is now interactive and prioritized. **All
client-side and pure-derived** — no scanner, API, `lib/types.ts` contract, or
`lib/riskScore.ts` scoring changes.

- **Filters** — `BentoGrid.tsx` is now a client component owning the filter
  state. Severity pills in `RiskScoreCard.tsx` and category chips in the new
  `FilterBar.tsx` narrow which findings render; a "Clear filters" affordance
  appears only when a filter is active, and an empty-state hint shows when no
  finding matches.
- **Collapsible findings** — `FindingRow.tsx` is now a client component; each
  finding collapses to a one-line header (title + severity + chevron) and
  expands via the CSS `grid-template-rows: 0fr→1fr` technique. Default expanded
  for medium+ severities, collapsed for info/low.
- **Action plan** — new `ActionPlan.tsx`: actionable findings (info excluded)
  sorted critical→low via `sortBySeverity` into a numbered remediation
  checklist, each with its `recommendation` (fallback to `description`). Shows an
  "all clear" empty state at high scores.

Verify: `npm run build` exits 0; clicking pills/chips filters findings; finding
rows expand/collapse; the action plan ranks fixes and shows the all-clear state
on a clean target.

## Glassmorphism UI overhaul (added)

Full-screen, premium glass aesthetic over the existing charcoal/forest palette.
**Pure-presentation** — no scanner, API, `lib/types.ts` contract, or
`lib/riskScore.ts` scoring changes.

- **Full-screen layout** — `app/page.tsx` container widened `max-w-5xl` →
  `max-w-7xl`; header is now a glass hero that wraps `ScanInput`. `BentoGrid` is
  `md:grid-cols-2 xl:grid-cols-3` (hero/plan/filter span full width).
- **Glass cards** — `.glass-card` utility in `app/globals.css` (translucent
  `--color-surface-glass` + `backdrop-filter` blur + hover-elevate) replaces the
  old `rounded-xl border bg-[var(--color-surface)]` literal across every card.
  `card-rise` adds a fade+rise mount animation; `body::before` paints an ambient
  forest radial backdrop. All motion gated behind `prefers-reduced-motion`.
- **Animations** — Scan button (`ScanInput.tsx`) lifts/glows on hover, presses on
  active, and shows a spinner while scanning; severity pills (`RiskScoreCard`) and
  category chips (`FilterBar`) lift on hover.
- **Pie chart** — new `SeverityPieChart.tsx`: Recharts (`recharts` ^3) donut of
  `risk.counts` by severity, center total + legend, resolving `--color-sev-*`
  tokens via `getComputedStyle` (hex fallbacks for first paint). Sits beside the
  score card; calm empty state when there are no findings.

Verify: `npm install` (adds `recharts`) + `npm run build` exit 0; report fills
the wide container with a 3-col bento at `xl`; cards lift on hover; the donut
shows the correct muted severity colors + counts; the 3D tree still renders.
Verified end-to-end via headless-Chrome screenshots (URL scan, grade D, 8
findings: high 2 / medium 1 / low 3 / info 2).

## Light "Organic Biophilic" redesign (added)

Re-skinned the whole UI from the dark charcoal theme to a fresh, light
nature/tree aesthetic (design direction from the `ui-ux-pro-max` skill).
**Pure-presentation** — structure, scanner, API, contract, and scoring unchanged.
Token names are reused verbatim; only their *values* change, so components
inherit the new look with no structural edits.

- **Light palette** — `app/globals.css` `@theme` rewritten: mint bg (`#f0fdf4`),
  white surfaces, forest-green primary (`#15803d`/`#059669`/`#22c55e`), a new warm
  **amber accent** (`--color-accent #d97706`) for the one primary CTA, and
  light-tuned severity colors. Frosted-white glass (`--color-surface-glass`), soft
  forest-tinted shadows, organic 1.125rem radii, and a sunlit light-green
  `body::before` backdrop.
- **Staggered entrance** — a `.stagger` parent on the `BentoGrid` container
  cascades each `.card-rise` child's entrance (~60ms apart) so the report blooms
  in. Reduced-motion zeroes the delays.
- **3D tree relit for light** — `lib/treeHealth.ts` + `components/tree/Blooms.tsx`
  color constants retuned (vivid greens, warm-legible withered tones, soft blossom
  blooms, sunlit motes); `components/tree/HealthTree.tsx` lighting brightened
  (white sky / mint bounce / warm sun key). **No logic/threshold changes** — tree
  health still tracks the score identically.
- **CTA + polish** — `ScanInput` Scan button is now the amber CTA; `cursor-pointer`
  on pills/chips/findings; `FindingRow` evidence block uses a legible light tint;
  pie chart fallback hexes + tooltip surface updated to light values (it already
  re-resolves `--color-sev-*` at runtime).

Verify: `npm run build` exits 0; whole app is light green/nature themed (no
leftover charcoal); amber Scan CTA; cards lift + stagger in; the 3D tree reads
beautifully on white and still withers/blooms with the score. Verified via
headless-Chrome screenshots (URL scan, grade D / 40, withered amber tree on a
white card).

## Vercel Deployment Support (added)

Configured the application to support seamless deployment to Vercel Serverless Functions:
- **Build Step Hook**: Modified `package.json` to install Python dependencies directly to the `scanners/` directory target during the Vercel build step: `pip3 install --target scanners -r scanners/requirements.txt`.
- **Next.js Output File Tracing**: Configured `outputFileTracingIncludes` in `next.config.ts` to explicitly bundle the `scanners/` folder (including the Python scripts and target-installed packages) for both the `/api/scan` and `/api/simulate` serverless endpoints.
- **Verification**: `npm run build` runs successfully, executing the dependency target installation and validating the Next.js bundle tracing.

## Native TypeScript Migration (added)

To resolve Vercel runtime constraints (`spawn python3 ENOENT` due to lack of a Python interpreter in the Node.js runtime container), we migrated the entire scanner and attack prober codebase from Python to native Node.js/TypeScript:
- **Header & Cookie Probing**: Ported to native HTTP requests utilizing global `fetch` and reading `Set-Cookie` configurations via `getSetCookie()`.
- **Benign XSS Surface Probes**: Implemented query parameter injection checks using the native `URL` API.
- **TLS Handshake Verification**: Connects over TLS using the native `tls` module, allowing handshakes to complete on verification failure (`rejectUnauthorized: false`), and manually audits `socket.authorizationError` alongside the certificate properties (`valid_to`, `issuer`, `subject`, `protocol`, `cipher`).
- **Dependency Scan & OSV.devbatch client**: Fetches package files from GitHub API/raw services and batch-queries OSV.dev natively.
- **Verification**: Built and validated the compilation using Next.js 16 (Turbopack) successfully. The application runs natively in Node.js, removing all Python dependencies and tracing hacks.


