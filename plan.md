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
                 ├── url  → header_scanner.py + xss_scanner.py + tls/cookie checks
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
    ├── header_scanner.py        # security headers + cookie flags + TLS
    ├── xss_scanner.py           # reflected-param probe with benign payloads
    ├── dep_scanner.py           # parse package.json / requirements.txt
    └── osv.py                   # OSV.dev batch query client
```

---

## Scanner detail

### URL scan (`header_scanner.py`, `xss_scanner.py`)
- **Security headers**: presence/quality of CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy. Missing/weak → finding with severity.
- **Transport/TLS**: HTTP→HTTPS redirect, HTTPS reachable, HSTS max-age sanity.
- **Cookies**: `Secure`, `HttpOnly`, `SameSite` flags on `Set-Cookie`.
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
