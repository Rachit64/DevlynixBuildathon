# Silent Coder — Lightweight Vulnerability Scanner

Paste a **URL** or a **GitHub repository link** and get a clean, risk-classified
security report. Built for a fresh, light **"Organic Biophilic"** aesthetic:
a sunlit mint backdrop, crisp white **glassmorphism** cards on a full-screen
Bento-grid, deep forest-green accents, and a warm amber Scan button. Cards are
frosted and lift on hover, bloom in with a stagger, and buttons/pills animate.

The score card features a **3D "health tree"** (React Three Fiber): it grows
lush, green, and blooming when a target scores well, and turns sparse, withered,
and bare when it scores poorly — a living, at-a-glance health gauge that
transitions smoothly with the score. Beside it, a **severity donut chart**
(Recharts) breaks the findings down by severity.

## What it checks

**For a URL**
- Security headers: CSP, HSTS (+ strength), X-Frame-Options, X-Content-Type-Options,
  Referrer-Policy, Permissions-Policy
- Transport: HTTP-vs-HTTPS
- Cookies: Secure / HttpOnly / SameSite flags
- Basic reflected-XSS probe on query parameters (heuristic, non-destructive)
- TLS certificate: expiry (expired / ≤14d / ≤30d), trust & self-signed, hostname
  mismatch, and obsolete protocols (TLSv1.1 and below) — one read-only handshake

**For a GitHub repo**
- Parses `package.json` (npm) and `requirements.txt` (PyPI)
- Looks up dependencies against [OSV.dev](https://osv.dev) for known vulnerabilities
- Flags unpinned versions

Each scan produces an overall **safety score (0–100)** and **letter grade (A–F)**.

## Stack
Next.js 15 (App Router) + React 19 + TypeScript + Tailwind v4, with Python 3
scanner scripts spawned by the API route. React Three Fiber renders the 3D health
tree and Recharts renders the severity donut. No API keys required.

## Quick start

```bash
# 1. Python scanners
python3 -m venv scanners/.venv
scanners/.venv/bin/pip install -r scanners/requirements.txt

# 2. Web app
npm install
npm run dev      # open http://localhost:3000
```

Optional: export `GITHUB_TOKEN` to raise GitHub API rate limits for repo scans.

## Run a scanner directly

```bash
scanners/.venv/bin/python scanners/main.py --type url  --target https://example.com
scanners/.venv/bin/python scanners/main.py --type repo --target https://github.com/lodash/lodash
```

Each prints a single JSON document (the `ScannerOutput` contract in `lib/types.ts`).

## Project layout & internals
See [`CLAUDE.md`](./CLAUDE.md) for an architecture overview and
[`.kiro/steering/`](./.kiro/steering/) for product / tech / structure steering docs.

## Safety
All probes are read-only, non-destructive, GET-only, single-host, and rate-limited.
Scan only targets you own or are authorized to test.
