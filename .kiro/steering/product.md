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
  cookie flags (Secure/HttpOnly/SameSite), and a basic reflected-XSS probe.
- **Repo scan**: parse `package.json` (npm) and `requirements.txt` (PyPI) from a
  public GitHub repo, look up dependencies against **OSV.dev**, flag known vulns
  and unpinned versions.
- **Risk classification**: weighted severity score → 0–100 + letter grade A–F.
- **3D health tree**: a procedural tree in the score card that is lush, green,
  and blooming at high scores and sparse, withered, and bare at low scores —
  transitioning gradually with the score. Emotional, at-a-glance health signal.

## Out of scope (for now)
- Authenticated scans, crawling/spidering, lockfile transitive resolution,
  active exploitation, multi-page sites, scheduled/recurring scans.

## Safety stance
All probes are **read-only, non-destructive, GET-only, single-host**, with hard
request and time caps. This tool is for scanning targets you own or are
authorized to test.

## Global UI/UX mandate — "Silent Coder" aesthetic
- Deep **charcoal** backgrounds, subtle **forest-green** highlights.
- Clean, modern **Bento-grid** layout.
- **No neon, no hyper-bright colors.** Severity colors are muted. The 3D tree
  obeys this too: muted forest greens, soft blush blooms (not hot pink),
  withered browns from the severity palette.
- Palette is defined once in `app/globals.css` (`@theme` tokens). Always use
  those CSS variables — never hardcode bright hex values. `lib/treeHealth.ts`
  mirrors these tokens as constants (kept in sync with a comment pointer).
