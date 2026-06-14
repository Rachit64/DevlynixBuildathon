# Product Steering — Silent Coder Vulnerability Scanner

## The problem
Developers frequently push code without checking basic security misconfigurations:
missing security headers, weak cookie flags, plain-HTTP transport, reflected-XSS
surface, and known-vulnerable dependencies.

## What we're building
An automated web scanner dashboard. A user pastes a **URL** or a **GitHub repo
link**; the backend scans it and renders a clean, visually-appealing
**risk-classification report** (overall grade + per-category findings).

## Target user
Developers and small teams who want a fast, no-setup sanity check on a site or
repo they own — defensive, educational tooling.

## MVP scope (current)
- **URL scan**: security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options,
  Referrer-Policy, Permissions-Policy), HSTS strength, HTTP-vs-HTTPS transport,
  cookie flags (Secure/HttpOnly/SameSite), a basic reflected-XSS probe, and a
  **TLS certificate inspection** (expiry windows, trust/self-signed, hostname
  mismatch, obsolete protocol via a single read-only handshake).
- **Repo scan**: parse `package.json` (npm) and `requirements.txt` (PyPI) from a
  public GitHub repo, look up dependencies against **OSV.dev**, flag known vulns
  and unpinned versions.
- **Risk classification**: weighted severity score → 0–100 + letter grade A–F.
- **Interactive report**: clickable severity pills + category chips filter the
  findings; each finding collapses to a one-line summary and expands on click.
- **Action plan**: a prioritized remediation checklist — actionable findings
  (info excluded) ranked critical→low into a numbered "fix-this-first" list.
- **3D health tree**: a procedural tree in the score card that is lush, green,
  and blooming at high scores and sparse, withered, and bare at low scores —
  transitioning gradually with the score. Emotional, at-a-glance health signal.
- **Severity donut**: a Recharts pie/donut breaking the findings down by
  severity (center total + legend), beside the score card.

## Out of scope (for now)
- Authenticated scans, crawling/spidering, lockfile transitive resolution,
  active exploitation, multi-page sites, scheduled/recurring scans.

## Safety stance
All probes are **read-only, non-destructive, GET-only, single-host**, with hard
request and time caps. This tool is for scanning targets you own or are
authorized to test.

## Global UI/UX mandate — Organic Biophilic (light)
- Fresh, light **nature/tree** aesthetic: a **sunlit mint** page (`#f0fdf4`),
  **crisp white** cards, deep **forest-green** accents, and a warm **amber**
  accent (`#d97706`) reserved for the single primary CTA (the Scan button).
- Clean, modern **full-screen Bento-grid** layout (caps at `max-w-7xl`, 3 columns
  at `xl`), with rounded/organic card shapes.
- **Glassmorphism**: frosted-white `.glass-card` surfaces with a backdrop blur
  and soft forest-tinted shadow over an ambient sunlit light-green backdrop; cards
  lift on hover and bloom in with a stagger; buttons and filter pills animate (all
  motion disabled under `prefers-reduced-motion`).
- **WCAG-AA contrast, no muddy darks.** Severity colors are vivid-but-legible on
  the light background. The 3D tree matches: lush vivid greens when healthy,
  warm-but-readable withered tones when sick, soft blossom blooms, sunlit motes.
- Palette is defined once in `app/globals.css` (`@theme` tokens). Always use
  those CSS variables — never hardcode hex values. `lib/treeHealth.ts` and
  `components/tree/Blooms.tsx` mirror these tokens as three.js constants (WebGL
  can't read CSS vars; kept in sync with a comment pointer).
