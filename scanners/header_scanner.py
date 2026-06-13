"""
Security-header, transport, and cookie checks for a live URL.

All checks are read-only GET requests against the single user-supplied host.
Returns (findings, warnings, meta) tuples; never raises for network issues —
those become warnings so the overall scan still produces a report.
"""
from __future__ import annotations

import requests

REQUEST_TIMEOUT = 10  # seconds per request
USER_AGENT = "SilentCoder-Scanner/0.1 (+defensive security tooling)"

# Header -> (severity, human title, recommendation). Presence is checked
# case-insensitively. CSP missing is the most serious; the rest are medium/low.
EXPECTED_HEADERS = {
    "content-security-policy": (
        "high",
        "Content-Security-Policy header missing",
        "Add a CSP to mitigate XSS and data-injection attacks.",
    ),
    "strict-transport-security": (
        "high",
        "Strict-Transport-Security (HSTS) header missing",
        "Add HSTS with a long max-age to enforce HTTPS.",
    ),
    "x-frame-options": (
        "medium",
        "X-Frame-Options header missing",
        "Set X-Frame-Options: DENY or use CSP frame-ancestors to prevent clickjacking.",
    ),
    "x-content-type-options": (
        "low",
        "X-Content-Type-Options header missing",
        "Set X-Content-Type-Options: nosniff to stop MIME-type sniffing.",
    ),
    "referrer-policy": (
        "low",
        "Referrer-Policy header missing",
        "Set a Referrer-Policy such as strict-origin-when-cross-origin.",
    ),
    "permissions-policy": (
        "low",
        "Permissions-Policy header missing",
        "Restrict powerful browser features with a Permissions-Policy.",
    ),
}

HEADER_DOCS = "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers"


def _finding(fid, severity, title, description, recommendation=None, evidence=None, reference=None):
    f = {
        "id": fid,
        "category": "headers",
        "severity": severity,
        "title": title,
        "description": description,
    }
    if recommendation:
        f["recommendation"] = recommendation
    if evidence:
        f["evidence"] = evidence
    if reference:
        f["reference"] = reference
    return f


def scan_headers_and_transport(target: str):
    findings: list[dict] = []
    warnings: list[str] = []
    meta: dict[str, object] = {}

    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})

    try:
        resp = session.get(target, timeout=REQUEST_TIMEOUT, allow_redirects=True)
    except requests.RequestException as exc:
        warnings.append(f"Could not reach {target}: {exc}")
        return findings, warnings, meta

    meta["finalUrl"] = resp.url
    meta["statusCode"] = resp.status_code
    headers = {k.lower(): v for k, v in resp.headers.items()}

    # --- Security headers ---
    for name, (severity, title, recommendation) in EXPECTED_HEADERS.items():
        if name not in headers:
            findings.append(
                _finding(
                    f"header.{name}.missing",
                    severity,
                    title,
                    f"The response did not include the {name} header.",
                    recommendation=recommendation,
                    reference=f"{HEADER_DOCS}/{name.title()}",
                )
            )

    # Weak HSTS: present but short max-age
    hsts = headers.get("strict-transport-security", "")
    if hsts and "max-age" in hsts.lower():
        try:
            max_age = int(hsts.lower().split("max-age=")[1].split(";")[0].strip())
            if max_age < 15552000:  # ~180 days
                findings.append(
                    _finding(
                        "header.hsts.short",
                        "low",
                        "HSTS max-age is short",
                        f"HSTS max-age is {max_age}s; consider at least 15552000 (180 days).",
                        evidence=hsts,
                    )
                )
        except (IndexError, ValueError):
            pass

    # --- Transport ---
    if resp.url.startswith("http://"):
        findings.append(
            _finding(
                "transport.no-https",
                "high",
                "Site served over plain HTTP",
                "The final URL is not HTTPS; traffic can be intercepted.",
                recommendation="Serve all traffic over HTTPS and redirect HTTP to HTTPS.",
                evidence=resp.url,
            )
        )
        # Re-tag as transport category
        findings[-1]["category"] = "transport"

    # Did an http:// target upgrade to https?
    if target.startswith("http://") and resp.url.startswith("https://"):
        meta["upgradedToHttps"] = "true"

    # --- Cookies ---
    for cookie in resp.cookies:
        problems = []
        if not cookie.secure:
            problems.append("missing Secure")
        # HttpOnly / SameSite live in the _rest dict of http.cookiejar cookies
        rest = {k.lower(): v for k, v in (cookie._rest or {}).items()}  # type: ignore[attr-defined]
        if "httponly" not in rest:
            problems.append("missing HttpOnly")
        if "samesite" not in rest:
            problems.append("missing SameSite")
        if problems:
            sev = "medium" if "missing Secure" in problems else "low"
            f = _finding(
                f"transport.cookie.{cookie.name}",
                sev,
                f"Cookie '{cookie.name}' has weak flags",
                f"Cookie '{cookie.name}' is {', '.join(problems)}.",
                recommendation="Set Secure, HttpOnly, and SameSite on session cookies.",
            )
            f["category"] = "transport"
            findings.append(f)

    meta["headersChecked"] = len(EXPECTED_HEADERS)
    return findings, warnings, meta
