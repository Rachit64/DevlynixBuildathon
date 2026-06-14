#!/usr/bin/env python3
"""
"Simulate Attacks" susceptibility prober.

SAFETY POSTURE (non-negotiable): these are SAFE, non-destructive susceptibility
probes — benign payloads + response analysis ONLY. NO real exploitation, NO
DoS/flooding, NO auth bypass. GET-mostly, single-host, with hard request and
time caps. The "simulation" is the 3D dramatization on the client; this module
never performs offensive action. Use only on targets you own or are authorized
to test.

Invoked by the Node orchestration layer (lib/scanRunner.ts) as:

    python scanners/simulate.py --target <url>

Prints a SINGLE JSON object on stdout conforming to the `SimulatorOutput`
contract defined in lib/simulateTypes.ts (keep this docstring in sync with it):

    {
      "target":    str,
      "scannedAt": ISO-8601 str,
      "attacks":   [ AttackResult, ... ],   # one per probe (8)
      "findings":  [ Finding, ... ],        # DERIVED from attacks[]
      "warnings":  [ str, ... ],            # warnings[0] is the safety disclaimer
      "meta":      { str: str | number }
    }

An AttackResult is:

    {
      "id": str, "label": str,
      "attackClass": "xss"|"sqli"|"clickjacking"|"open-redirect"|
                     "sensitive-path"|"csrf"|"security-headers"|"transport",
      "verdict": "defended"|"vulnerable"|"inconclusive",
      "severity": "critical"|"high"|"medium"|"low"|"info",
      "description": str, "payloadSummary": str,
      "evidence": str?, "recommendation": str?, "reference": str?,
      "durationMs": int?
    }

A Finding (lib/types.ts) is:

    {
      "id": str, "category": "headers"|"dependencies"|"xss"|"transport"|"tls",
      "severity": "critical"|"high"|"medium"|"low"|"info",
      "title": str, "description": str,
      "recommendation": str?, "evidence": str?, "reference": str?
    }

Diagnostics go to stderr; stdout is reserved for the JSON document. A top-level
try/except converts ANY error into warnings — it never raises to stdout.
"""
from __future__ import annotations

import argparse
import datetime
import json
import re
import sys
import traceback
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

import requests

from header_scanner import scan_headers_and_transport
from xss_scanner import scan_xss
from tls_scanner import scan_tls

# --- Constants (duplicated per-file per this codebase's convention) -----------
REQUEST_TIMEOUT = 8  # seconds per request
MAX_TOTAL_REQUESTS = 20  # hard cap across the whole simulation run
USER_AGENT = "SilentCoder-Sim/0.1 (+defensive susceptibility probe; non-destructive)"

DISCLAIMER = (
    "These are SAFE, non-destructive susceptibility probes (benign payloads + "
    "response analysis only) — no exploitation, flooding, or auth bypass. Use "
    "only on targets you own or are authorized to test."
)

# Severity ordering, worst first, for picking the worst of a set.
_SEVERITY_RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}

# Benign XSS marker (mirrors xss_scanner.py so behaviour matches the scanner).
XSS_MARKER = "dvXSS9173"
XSS_PAYLOAD = f'"\'<{XSS_MARKER}>'

# SQL error signatures — signature DETECTION only, never data extraction.
SQLI_SIGNATURES = [
    r"SQL syntax",
    r"mysql_fetch",
    r"ORA-\d{5}",
    r"PostgreSQL.*ERROR",
    r"SQLite3::",
    r"ODBC SQL",
    r"Unclosed quotation mark",
]

# Redirect-ish parameter names we will reuse if present.
REDIRECT_PARAMS = ("next", "url", "redirect", "return")

# Benign offsite probe destination for the open-redirect check.
REDIRECT_PROBE_TARGET = "https://example.org/sc-probe"

# Same-host sensitive paths to probe (read-only GET, capped at 5).
SENSITIVE_PATHS = [
    "/.git/config",
    "/.env",
    "/.well-known/security.txt",
    "/robots.txt",
    "/server-status",
]


def _now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def _worst_severity(severities) -> str:
    """Return the most-severe severity in an iterable (default 'info')."""
    worst = "info"
    for sev in severities:
        if _SEVERITY_RANK.get(sev, 99) < _SEVERITY_RANK.get(worst, 99):
            worst = sev
    return worst


def _session() -> requests.Session:
    s = requests.Session()
    s.headers.update({"User-Agent": USER_AGENT})
    return s


def _budget_get(session, budget, url, **kwargs):
    """Spend one unit of the shared request budget on a GET. Returns the
    response, or None if the budget is exhausted (caller treats that as
    inconclusive). Network errors propagate to the caller's try/except."""
    if budget[0] <= 0:
        return None
    budget[0] -= 1
    kwargs.setdefault("timeout", REQUEST_TIMEOUT)
    return session.get(url, **kwargs)


def _attack(
    aid,
    label,
    attack_class,
    verdict,
    severity,
    description,
    payload_summary,
    evidence=None,
    recommendation=None,
    reference=None,
):
    a = {
        "id": aid,
        "label": label,
        "attackClass": attack_class,
        "verdict": verdict,
        "severity": severity,
        "description": description,
        "payloadSummary": payload_summary,
    }
    if evidence:
        a["evidence"] = evidence
    if recommendation:
        a["recommendation"] = recommendation
    if reference:
        a["reference"] = reference
    return a


# -----------------------------------------------------------------------------
# Probes. Each returns (AttackResult dict, list[str] warnings).
# All reuse a shared response/findings context where possible to stay frugal.
# -----------------------------------------------------------------------------
def probe_security_headers(header_findings):
    """Probe 1 — missing security headers from the reused headers scan."""
    missing = [f for f in header_findings if f["id"].endswith(".missing")]
    if missing:
        worst = _worst_severity(f["severity"] for f in missing)
        names = [f["id"].split(".")[1] for f in missing]
        return _attack(
            "attack.security-headers",
            "Security Headers",
            "security-headers",
            "vulnerable",
            worst,
            "Inspected the response headers for the standard set of defensive "
            "security headers (CSP, HSTS, X-Frame-Options, etc.).",
            "GET / (inspect response headers)",
            evidence="Missing: " + ", ".join(names),
            recommendation="Add the missing security headers; CSP and HSTS are the highest priority.",
            reference="https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers",
        ), []
    return _attack(
        "attack.security-headers",
        "Security Headers",
        "security-headers",
        "defended",
        "info",
        "Inspected the response headers for the standard set of defensive "
        "security headers; all expected headers were present.",
        "GET / (inspect response headers)",
        evidence="All expected security headers present.",
    ), []


def probe_clickjacking(header_findings):
    """Probe 2 — clickjacking: X-Frame-Options missing AND no CSP frame-ancestors."""
    xfo_missing = any(f["id"] == "header.x-frame-options.missing" for f in header_findings)
    # CSP missing means there is certainly no frame-ancestors directive either.
    csp_missing = any(f["id"] == "header.content-security-policy.missing" for f in header_findings)
    # We only have the response-derived findings, so "CSP present" is inferred
    # from the absence of the CSP-missing finding (frame-ancestors can't be read
    # here without the raw header; treat any present CSP as a possible defense).
    if xfo_missing and csp_missing:
        return _attack(
            "attack.clickjacking",
            "Clickjacking",
            "clickjacking",
            "vulnerable",
            "medium",
            "Checked whether the page can be framed by another origin. No "
            "X-Frame-Options header and no CSP frame-ancestors directive were found.",
            "GET / (inspect X-Frame-Options / CSP frame-ancestors)",
            evidence="X-Frame-Options missing and no CSP frame-ancestors directive.",
            recommendation="Set X-Frame-Options: DENY or a CSP frame-ancestors directive.",
            reference="https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-Frame-Options",
        ), []
    return _attack(
        "attack.clickjacking",
        "Clickjacking",
        "clickjacking",
        "defended",
        "info",
        "Checked whether the page can be framed by another origin. A framing "
        "control (X-Frame-Options or CSP frame-ancestors) appears to be in place.",
        "GET / (inspect X-Frame-Options / CSP frame-ancestors)",
        evidence="Framing control present.",
    ), []


def probe_transport(target, header_findings):
    """Probe 3 — transport: combine header transport findings + TLS handshake."""
    warnings: list[str] = []
    transport_findings = [
        f
        for f in header_findings
        if f["id"] == "transport.no-https"
        or f["id"] == "header.hsts.short"
        or f["id"].startswith("transport.cookie.")
    ]
    tls_findings, tls_warnings, _tls_meta = scan_tls(target)
    warnings.extend(tls_warnings)

    no_https = any(f["id"] == "transport.no-https" for f in transport_findings)
    bad_tls = [f for f in tls_findings if f["id"] != "tls.cert.valid" and f["severity"] != "info"]

    reachable = bool(tls_findings) or bool(transport_findings)

    if no_https or bad_tls:
        sev_pool = [f["severity"] for f in bad_tls]
        if no_https:
            sev_pool.append("high")
        worst = _worst_severity(sev_pool)
        ev_parts = []
        if no_https:
            ev_parts.append("served over plain HTTP")
        ev_parts.extend(f["id"] for f in bad_tls)
        ev_parts.extend(f["id"] for f in transport_findings if f["id"] != "transport.no-https")
        return _attack(
            "attack.transport",
            "Transport / TLS",
            "transport",
            "vulnerable",
            worst,
            "Inspected the transport security posture: HTTPS usage, the TLS "
            "certificate/protocol, and cookie transport flags.",
            "GET / + one TLS handshake (read-only)",
            evidence="; ".join(ev_parts) or "transport weakness detected",
            recommendation="Serve all traffic over HTTPS with a valid certificate, modern TLS, and secure cookies.",
        ), warnings

    if not reachable:
        return _attack(
            "attack.transport",
            "Transport / TLS",
            "transport",
            "inconclusive",
            "info",
            "Could not establish a connection to inspect transport security.",
            "GET / + one TLS handshake (read-only)",
            evidence="host unreachable",
        ), warnings

    return _attack(
        "attack.transport",
        "Transport / TLS",
        "transport",
        "defended",
        "info",
        "Inspected the transport security posture: HTTPS is in use and the TLS "
        "certificate is valid with no transport weaknesses flagged.",
        "GET / + one TLS handshake (read-only)",
        evidence="HTTPS in use; TLS certificate valid.",
    ), warnings


def probe_csrf(target, session, budget):
    """Probe 4 — CSRF: a session-like cookie missing SameSite is susceptible.

    scan_headers_and_transport doesn't hand back the raw response, so we do ONE
    additional read-only GET here to read resp.cookies (counted against budget)."""
    warnings: list[str] = []
    try:
        resp = _budget_get(session, budget, target, allow_redirects=True)
    except requests.RequestException as exc:
        warnings.append(f"CSRF probe could not reach {target}: {exc}")
        return _attack(
            "attack.csrf",
            "CSRF / SameSite",
            "csrf",
            "inconclusive",
            "info",
            "Inspected Set-Cookie flags for SameSite protection on session cookies.",
            "GET / (inspect Set-Cookie SameSite flag)",
            evidence="host unreachable",
        ), warnings

    if resp is None:
        return _attack(
            "attack.csrf",
            "CSRF / SameSite",
            "csrf",
            "inconclusive",
            "info",
            "Inspected Set-Cookie flags for SameSite protection on session cookies.",
            "GET / (inspect Set-Cookie SameSite flag)",
            evidence="request budget exhausted",
        ), warnings

    cookies = list(resp.cookies)
    if not cookies:
        return _attack(
            "attack.csrf",
            "CSRF / SameSite",
            "csrf",
            "inconclusive",
            "info",
            "Inspected Set-Cookie flags for SameSite protection on session cookies.",
            "GET / (inspect Set-Cookie SameSite flag)",
            evidence="no cookies set",
        ), warnings

    session_like = ("sess", "sid", "session", "auth", "token", "login", "csrf")
    weak = []
    for cookie in cookies:
        rest = {k.lower(): v for k, v in (cookie._rest or {}).items()}  # type: ignore[attr-defined]
        has_samesite = "samesite" in rest
        looks_session = any(k in cookie.name.lower() for k in session_like)
        if looks_session and not has_samesite:
            weak.append(cookie.name)

    if weak:
        return _attack(
            "attack.csrf",
            "CSRF / SameSite",
            "csrf",
            "vulnerable",
            "medium",
            "A session-like cookie is set without the SameSite attribute, leaving "
            "it attachable to cross-site requests (CSRF surface).",
            "GET / (inspect Set-Cookie SameSite flag)",
            evidence="Cookie(s) missing SameSite: " + ", ".join(weak),
            recommendation="Set SameSite=Lax or Strict (plus Secure and HttpOnly) on session cookies.",
            reference="https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Set-Cookie/SameSite",
        ), warnings

    return _attack(
        "attack.csrf",
        "CSRF / SameSite",
        "csrf",
        "defended",
        "info",
        "Inspected Set-Cookie flags; session cookies carry a SameSite attribute.",
        "GET / (inspect Set-Cookie SameSite flag)",
        evidence="Session cookies set SameSite.",
    ), warnings


def probe_xss(target):
    """Probe 5 — reflected XSS, reusing scan_xss()."""
    warnings: list[str] = []
    findings, x_warnings, _meta = scan_xss(target)
    warnings.extend(x_warnings)

    reflected = [f for f in findings if f["id"].startswith("xss.reflected.")]
    encoded = [f for f in findings if f["id"].startswith("xss.reflected-encoded.")]
    no_params = any(f["id"] == "xss.no-params" for f in findings)

    payload_summary = f'GET ?<param>={XSS_PAYLOAD}'

    if reflected:
        params = [f["id"].split("xss.reflected.", 1)[1] for f in reflected]
        return _attack(
            "attack.xss",
            "Reflected XSS",
            "xss",
            "vulnerable",
            "high",
            "Injected a unique benign marker into each query parameter and found "
            "it reflected into the response unescaped (a reflected-XSS sink).",
            payload_summary,
            evidence="Unescaped reflection in param(s): " + ", ".join(params),
            recommendation="Context-encode all user input before rendering it into HTML.",
            reference="https://owasp.org/www-community/attacks/xss/",
        ), warnings

    if encoded:
        params = [f["id"].split("xss.reflected-encoded.", 1)[1] for f in encoded]
        return _attack(
            "attack.xss",
            "Reflected XSS",
            "xss",
            "defended",
            "info",
            "Injected a unique benign marker into each query parameter; reflected "
            "values were HTML-encoded, so no unescaped sink was found.",
            payload_summary,
            evidence="Encoded reflection in param(s): " + ", ".join(params),
        ), warnings

    if no_params:
        return _attack(
            "attack.xss",
            "Reflected XSS",
            "xss",
            "inconclusive",
            "info",
            "The URL has no query parameters, so there was no reflected-XSS "
            "surface to probe.",
            payload_summary,
            evidence="no query params to probe",
        ), warnings

    return _attack(
        "attack.xss",
        "Reflected XSS",
        "xss",
        "defended",
        "info",
        "Injected a unique benign marker into each query parameter; no unescaped "
        "reflection was observed.",
        payload_summary,
        evidence="No unescaped reflection observed.",
    ), warnings


def probe_open_redirect(target, session, budget):
    """Probe 6 — open redirect: a benign offsite next= must not be honored.
    allow_redirects=False; we NEVER follow the redirect."""
    warnings: list[str] = []
    parsed = urlparse(target)
    params = parse_qs(parsed.query, keep_blank_values=True)

    # Reuse an existing redirect-ish param if present, else append ?next=.
    redirect_param = next((p for p in REDIRECT_PARAMS if p in params), None)
    if redirect_param is None:
        redirect_param = "next"
    injected = dict(params)
    injected[redirect_param] = [REDIRECT_PROBE_TARGET]
    probe_url = urlunparse(parsed._replace(query=urlencode(injected, doseq=True)))
    payload_summary = f"GET ?{redirect_param}={REDIRECT_PROBE_TARGET} (allow_redirects=False)"

    try:
        resp = _budget_get(session, budget, probe_url, allow_redirects=False)
    except requests.RequestException as exc:
        warnings.append(f"Open-redirect probe failed: {exc}")
        return _attack(
            "attack.open-redirect",
            "Open Redirect",
            "open-redirect",
            "inconclusive",
            "info",
            "Supplied a benign offsite URL in a redirect parameter to see whether "
            "the server would redirect off-host.",
            payload_summary,
            evidence="host unreachable",
        ), warnings

    if resp is None:
        return _attack(
            "attack.open-redirect",
            "Open Redirect",
            "open-redirect",
            "inconclusive",
            "info",
            "Supplied a benign offsite URL in a redirect parameter to see whether "
            "the server would redirect off-host.",
            payload_summary,
            evidence="request budget exhausted",
        ), warnings

    location = resp.headers.get("Location", "")
    if 300 <= resp.status_code < 400 and location:
        loc_host = urlparse(location).hostname or ""
        if "example.org" in loc_host:
            return _attack(
                "attack.open-redirect",
                "Open Redirect",
                "open-redirect",
                "vulnerable",
                "high",
                "The server issued a redirect to the attacker-supplied offsite URL "
                "without validation — an open-redirect.",
                payload_summary,
                evidence=f"Location: {location}",
                recommendation="Validate redirect targets against an allowlist of same-site paths.",
                reference="https://owasp.org/www-community/attacks/Open_redirect",
            ), warnings
        # Redirected, but to its own host — the offsite value was stripped/ignored.
        return _attack(
            "attack.open-redirect",
            "Open Redirect",
            "open-redirect",
            "defended",
            "info",
            "The server did not honor the attacker-supplied offsite redirect target.",
            payload_summary,
            evidence=f"Redirect stayed on-host (Location: {location}).",
        ), warnings

    if 200 <= resp.status_code < 300:
        return _attack(
            "attack.open-redirect",
            "Open Redirect",
            "open-redirect",
            "inconclusive",
            "info",
            "The redirect parameter did not trigger any redirect (the page rendered "
            "normally), so no open-redirect behaviour was observed.",
            payload_summary,
            evidence=f"No redirect issued (status {resp.status_code}).",
        ), warnings

    # 3xx without Location, or 4xx/5xx — treat as not honored.
    return _attack(
        "attack.open-redirect",
        "Open Redirect",
        "open-redirect",
        "defended",
        "info",
        "The server did not redirect to the attacker-supplied offsite target.",
        payload_summary,
        evidence=f"No offsite redirect (status {resp.status_code}).",
    ), warnings


def probe_sensitive_path(target, session, budget):
    """Probe 7 — sensitive file exposure on the SAME host only (cap 5)."""
    warnings: list[str] = []
    parsed = urlparse(target)
    scheme = parsed.scheme or "https"
    netloc = parsed.netloc
    base = f"{scheme}://{netloc}"
    payload_summary = "GET /.git/config, /.env, /.well-known/security.txt, /robots.txt, /server-status"

    exposed = []           # high-risk paths returning 200 with a body
    robots_ok = False
    timed_out = False
    probed = 0

    for path in SENSITIVE_PATHS[:5]:
        if budget[0] <= 0:
            timed_out = True  # treat budget exhaustion like an incomplete probe
            break
        url = base + path
        # Re-parse to guarantee we never traverse off the original host.
        if (urlparse(url).hostname or "") != (parsed.hostname or ""):
            continue
        probed += 1
        try:
            resp = _budget_get(session, budget, url, allow_redirects=False)
        except requests.RequestException as exc:
            warnings.append(f"Sensitive-path probe for {path} failed: {exc}")
            timed_out = True
            continue
        if resp is None:
            timed_out = True
            break
        if path in ("/.git/config", "/.env") and resp.status_code == 200 and (resp.text or "").strip():
            exposed.append(path)
        if path == "/robots.txt" and resp.status_code == 200:
            robots_ok = True

    if exposed:
        return _attack(
            "attack.sensitive-path",
            "Sensitive File Exposure",
            "sensitive-path",
            "vulnerable",
            "high",
            "Requested a small set of well-known sensitive paths; a secret/config "
            "file was served with a 200 and a non-empty body.",
            payload_summary,
            evidence="; ".join(f"{p} returned 200" for p in exposed),
            recommendation="Block access to dotfiles and config paths (.git, .env) at the web server.",
            reference="https://owasp.org/www-community/vulnerabilities/Information_exposure_through_files",
        ), warnings

    if timed_out:
        return _attack(
            "attack.sensitive-path",
            "Sensitive File Exposure",
            "sensitive-path",
            "inconclusive",
            "info",
            "Requested a small set of well-known sensitive paths but could not "
            "complete every probe (timeout or budget).",
            payload_summary,
            evidence=f"Probed {probed} path(s); some requests did not complete.",
        ), warnings

    evidence = "robots.txt present (expected); no sensitive files exposed." if robots_ok else "No sensitive files exposed."
    return _attack(
        "attack.sensitive-path",
        "Sensitive File Exposure",
        "sensitive-path",
        "defended",
        "info",
        "Requested a small set of well-known sensitive paths; no secret or config "
        "files were exposed.",
        payload_summary,
        evidence=evidence,
    ), warnings


def probe_sqli(target, session, budget):
    """Probe 8 — SQL injection susceptibility via error-signature DETECTION only.
    Sends a single benign quote on ONE param; never extracts data."""
    warnings: list[str] = []
    parsed = urlparse(target)
    params = parse_qs(parsed.query, keep_blank_values=True)

    if not params:
        return _attack(
            "attack.sqli",
            "SQL Injection",
            "sqli",
            "inconclusive",
            "info",
            "The URL has no query parameters, so there was no injection surface to probe.",
            "GET ?<param>='",
            evidence="no query params to probe",
        ), warnings

    name = next(iter(params.keys()))
    injected = dict(params)
    injected[name] = ["'"]
    probe_url = urlunparse(parsed._replace(query=urlencode(injected, doseq=True)))
    payload_summary = f"GET ?{name}='"

    try:
        resp = _budget_get(session, budget, probe_url, allow_redirects=True)
    except requests.RequestException as exc:
        warnings.append(f"SQLi probe failed: {exc}")
        return _attack(
            "attack.sqli",
            "SQL Injection",
            "sqli",
            "inconclusive",
            "info",
            "Sent a single benign quote and scanned the response for SQL error "
            "signatures, but the request failed.",
            payload_summary,
            evidence="host unreachable",
        ), warnings

    if resp is None:
        return _attack(
            "attack.sqli",
            "SQL Injection",
            "sqli",
            "inconclusive",
            "info",
            "Sent a single benign quote and scanned the response for SQL error "
            "signatures, but the request budget was exhausted.",
            payload_summary,
            evidence="request budget exhausted",
        ), warnings

    if resp.status_code >= 500:
        return _attack(
            "attack.sqli",
            "SQL Injection",
            "sqli",
            "inconclusive",
            "info",
            "Sent a single benign quote; the server returned a 5xx, which is not a "
            "reliable injection signal on its own.",
            payload_summary,
            evidence=f"server error (status {resp.status_code})",
        ), warnings

    body = resp.text or ""
    for sig in SQLI_SIGNATURES:
        match = re.search(sig, body, re.IGNORECASE)
        if match:
            return _attack(
                "attack.sqli",
                "SQL Injection",
                "sqli",
                "vulnerable",
                "high",
                "Sent a single benign quote into a parameter; the response leaked a "
                "database error message, indicating unsanitized input reaches a SQL query.",
                payload_summary,
                evidence=f"SQL error signature matched: {match.group(0)}",
                recommendation="Use parameterized queries / prepared statements and suppress DB errors.",
                reference="https://owasp.org/www-community/attacks/SQL_Injection",
            ), warnings

    return _attack(
        "attack.sqli",
        "SQL Injection",
        "sqli",
        "defended",
        "info",
        "Sent a single benign quote into a parameter; no SQL error signatures "
        "appeared in the response.",
        payload_summary,
        evidence=f"No SQL error signatures (status {resp.status_code}).",
    ), warnings


# -----------------------------------------------------------------------------
# Findings derivation. One Finding per attack so computeRisk/pie/tree work.
# -----------------------------------------------------------------------------
_ATTACK_CLASS_TO_CATEGORY = {
    "xss": "xss",
    "sqli": "xss",
    "transport": "transport",
    "csrf": "transport",
    "clickjacking": "headers",
    "open-redirect": "headers",
    "sensitive-path": "headers",
    "security-headers": "headers",
}


def _finding_from_attack(attack: dict) -> dict:
    severity = "info" if attack["verdict"] == "defended" else attack["severity"]
    finding = {
        "id": attack["id"],
        "category": _ATTACK_CLASS_TO_CATEGORY[attack["attackClass"]],
        "severity": severity,
        "title": f'{attack["label"]} — {attack["verdict"]}',
        "description": attack["description"],
    }
    if attack.get("recommendation"):
        finding["recommendation"] = attack["recommendation"]
    if attack.get("evidence"):
        finding["evidence"] = attack["evidence"]
    if attack.get("reference"):
        finding["reference"] = attack["reference"]
    return finding


def run(target: str) -> dict:
    warnings: list[str] = [DISCLAIMER]
    budget = [MAX_TOTAL_REQUESTS]
    session = _session()

    # Reuse the headers/transport scan ONCE; its findings feed three probes.
    header_findings, header_warnings, _header_meta = scan_headers_and_transport(target)
    warnings.extend(header_warnings)
    # scan_headers_and_transport made one network request of its own; account for it.
    budget[0] -= 1

    attacks: list[dict] = []

    a_headers, w = probe_security_headers(header_findings)
    attacks.append(a_headers)
    warnings.extend(w)

    a_click, w = probe_clickjacking(header_findings)
    attacks.append(a_click)
    warnings.extend(w)

    a_transport, w = probe_transport(target, header_findings)
    attacks.append(a_transport)
    warnings.extend(w)

    a_csrf, w = probe_csrf(target, session, budget)
    attacks.append(a_csrf)
    warnings.extend(w)

    a_xss, w = probe_xss(target)
    attacks.append(a_xss)
    warnings.extend(w)

    a_redirect, w = probe_open_redirect(target, session, budget)
    attacks.append(a_redirect)
    warnings.extend(w)

    a_path, w = probe_sensitive_path(target, session, budget)
    attacks.append(a_path)
    warnings.extend(w)

    a_sqli, w = probe_sqli(target, session, budget)
    attacks.append(a_sqli)
    warnings.extend(w)

    findings = [_finding_from_attack(a) for a in attacks]
    requests_used = MAX_TOTAL_REQUESTS - budget[0]

    return {
        "target": target,
        "scannedAt": _now_iso(),
        "attacks": attacks,
        "findings": findings,
        "warnings": warnings,
        "meta": {
            "probesRun": len(attacks),
            "requestsUsed": requests_used,
            "reusedScanners": "headers,xss,tls",
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Safe, non-destructive susceptibility prober (Simulate Attacks)."
    )
    parser.add_argument("--target", required=True)
    args = parser.parse_args()

    try:
        result = run(args.target)
    except Exception as exc:  # noqa: BLE001 - emit structured error, never crash to stdout
        traceback.print_exc(file=sys.stderr)
        result = {
            "target": args.target,
            "scannedAt": _now_iso(),
            "attacks": [],
            "findings": [],
            "warnings": [DISCLAIMER, f"Simulation error: {exc}"],
            "meta": {"error": "true"},
        }

    json.dump(result, sys.stdout)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
