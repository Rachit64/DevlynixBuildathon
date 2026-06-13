"""
Basic reflected-XSS surface probe.

This is a HEURISTIC, not a full scanner. For each query parameter on the target
URL we inject a unique benign marker and check whether it is reflected into the
response body unescaped. We do NOT attempt to execute script, pivot hosts, or
brute-force parameters. GET-only, single host, hard request cap.
"""
from __future__ import annotations

from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

import requests

REQUEST_TIMEOUT = 10
MAX_PARAM_PROBES = 10  # hard cap on injected requests
USER_AGENT = "SilentCoder-Scanner/0.1 (+defensive security tooling)"

# A marker that is unlikely to appear naturally and contains characters that,
# if reflected unescaped, indicate the response does not encode HTML metachars.
MARKER = "dvXSS9173"
PAYLOAD = f'"\'<{MARKER}>'


def _finding(fid, severity, title, description, recommendation=None, evidence=None):
    f = {
        "id": fid,
        "category": "xss",
        "severity": severity,
        "title": title,
        "description": description,
    }
    if recommendation:
        f["recommendation"] = recommendation
    if evidence:
        f["evidence"] = evidence
    return f


def scan_xss(target: str):
    findings: list[dict] = []
    warnings: list[str] = []
    meta: dict[str, object] = {}

    parsed = urlparse(target)
    params = parse_qs(parsed.query, keep_blank_values=True)

    if not params:
        meta["xssParamsProbed"] = 0
        findings.append(
            _finding(
                "xss.no-params",
                "info",
                "No query parameters to probe",
                "The URL has no query parameters, so no reflected-XSS surface was tested. "
                "Try a URL with parameters (e.g. ?q=test) to probe reflection.",
            )
        )
        return findings, warnings, meta

    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})

    probed = 0
    reflected_params = []

    for name in list(params.keys()):
        if probed >= MAX_PARAM_PROBES:
            warnings.append(
                f"Stopped after {MAX_PARAM_PROBES} parameter probes (request cap)."
            )
            break
        probed += 1

        injected = dict(params)
        injected[name] = [PAYLOAD]
        new_query = urlencode(injected, doseq=True)
        probe_url = urlunparse(parsed._replace(query=new_query))

        try:
            resp = session.get(probe_url, timeout=REQUEST_TIMEOUT, allow_redirects=True)
        except requests.RequestException as exc:
            warnings.append(f"Probe for param '{name}' failed: {exc}")
            continue

        body = resp.text
        # Unescaped reflection: the raw "<marker>" appears verbatim. If the app
        # encoded it (&lt;dvXSS...&gt;) the literal "<dvXSS" won't be present.
        if f"<{MARKER}>" in body:
            reflected_params.append(name)
            findings.append(
                _finding(
                    f"xss.reflected.{name}",
                    "high",
                    f"Parameter '{name}' reflects input unescaped",
                    f"The value of '{name}' was reflected into the response body without "
                    f"HTML-encoding, indicating a potential reflected-XSS sink.",
                    recommendation="Context-encode all user input before rendering it into HTML.",
                    evidence=f"<{MARKER}> found in response for param '{name}'",
                )
            )
        elif MARKER in body:
            # Reflected but encoded — informational, shows the param echoes input.
            findings.append(
                _finding(
                    f"xss.reflected-encoded.{name}",
                    "info",
                    f"Parameter '{name}' is reflected but encoded",
                    f"The value of '{name}' appears in the response but seems HTML-encoded. "
                    f"This is generally safe but worth confirming.",
                )
            )

    meta["xssParamsProbed"] = probed
    if reflected_params:
        meta["xssReflectedParams"] = ", ".join(reflected_params)
    return findings, warnings, meta
