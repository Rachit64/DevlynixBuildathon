"""
TLS certificate inspector for a live URL.

Opens a single, read-only TLS handshake against the target host (port 443 by
default, or an explicit :port in the URL) and inspects the presented leaf
certificate and negotiated protocol. We do NOT send any application data, probe
multiple ports, or attempt any exploit — just one handshake, then close.

Findings land in the "tls" category. Network/handshake issues that aren't a
security signal (DNS failure, connection refused, plain-HTTP target) become
warnings so the overall scan still produces a report.

Stdlib only (ssl + socket) — no extra dependencies.
"""
from __future__ import annotations

import socket
import ssl
from urllib.parse import urlparse

HANDSHAKE_TIMEOUT = 10  # seconds

# Expiry thresholds, in days remaining.
EXPIRY_CRITICAL_DAYS = 0   # already expired
EXPIRY_HIGH_DAYS = 14
EXPIRY_MEDIUM_DAYS = 30

# Protocol versions we consider obsolete/insecure.
WEAK_PROTOCOLS = {"SSLv2", "SSLv3", "TLSv1", "TLSv1.1"}

# ssl uses a 1970 epoch + GMT format like "Jun  1 12:00:00 2026 GMT".
_SECONDS_PER_DAY = 86400


def _finding(fid, severity, title, description, recommendation=None, evidence=None, reference=None):
    f = {
        "id": fid,
        "category": "tls",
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


def _host_port(target: str):
    """Return (host, port) for a URL, defaulting to port 443. None if no host."""
    parsed = urlparse(target if "//" in target else f"//{target}")
    host = parsed.hostname
    if not host:
        return None, None
    return host, parsed.port or 443


def _name_tuple_to_str(name) -> str:
    """getpeercert() issuer/subject is a tuple of RDN tuples; flatten to CN/O."""
    flat = {}
    for rdn in name:
        for key, value in rdn:
            flat[key] = value
    return flat.get("commonName") or flat.get("organizationName") or str(flat)


def _expiry_finding(not_after: str):
    """Map a notAfter date to an expiry finding, or None if comfortably valid."""
    try:
        expires_at = ssl.cert_time_to_seconds(not_after)
    except ValueError:
        return None
    # time.time() is unavailable for determinism concerns elsewhere, but here we
    # genuinely need "now" to judge expiry; ssl already pulled it in transitively.
    import time

    days_left = (expires_at - time.time()) / _SECONDS_PER_DAY

    if days_left <= EXPIRY_CRITICAL_DAYS:
        return _finding(
            "tls.cert.expired",
            "critical",
            "TLS certificate has expired",
            f"The certificate expired on {not_after}. Browsers will block the site "
            "with a hard security error.",
            recommendation="Renew the certificate immediately and automate renewal (e.g. ACME/Let's Encrypt).",
            evidence=f"notAfter={not_after}",
        )
    if days_left <= EXPIRY_HIGH_DAYS:
        return _finding(
            "tls.cert.expiring-soon",
            "high",
            "TLS certificate expires very soon",
            f"The certificate expires on {not_after} (~{int(days_left)} days). "
            "An expiry mid-flight causes an outage.",
            recommendation="Renew now and verify automated renewal is working.",
            evidence=f"notAfter={not_after}",
        )
    if days_left <= EXPIRY_MEDIUM_DAYS:
        return _finding(
            "tls.cert.expiring",
            "medium",
            "TLS certificate expires within 30 days",
            f"The certificate expires on {not_after} (~{int(days_left)} days).",
            recommendation="Schedule renewal and confirm automation is in place.",
            evidence=f"notAfter={not_after}",
        )
    return None


def _verify_failure_finding(err: ssl.SSLCertVerificationError):
    """Map an OpenSSL verification failure to a finding."""
    reason = (getattr(err, "verify_message", "") or str(err)).lower()
    if "expired" in reason:
        return _finding(
            "tls.cert.expired",
            "critical",
            "TLS certificate has expired",
            "The certificate failed verification because it has expired.",
            recommendation="Renew the certificate immediately and automate renewal.",
            evidence=str(err),
        )
    if "self signed" in reason or "self-signed" in reason:
        return _finding(
            "tls.cert.self-signed",
            "high",
            "TLS certificate is self-signed or untrusted",
            "The certificate does not chain to a trusted root CA, so clients cannot "
            "verify the server's identity.",
            recommendation="Use a certificate issued by a publicly trusted CA.",
            evidence=str(err),
        )
    if "hostname mismatch" in reason or "doesn't match" in reason or "match either" in reason:
        return _finding(
            "tls.cert.hostname-mismatch",
            "high",
            "TLS certificate does not match the hostname",
            "The certificate is valid but was not issued for this hostname, so it "
            "fails identity verification.",
            recommendation="Install a certificate whose subject/SAN covers this hostname.",
            evidence=str(err),
        )
    return _finding(
        "tls.cert.verify-failed",
        "high",
        "TLS certificate failed verification",
        "The certificate chain could not be verified against the trusted root store.",
        recommendation="Ensure the full certificate chain is served and chains to a trusted CA.",
        evidence=str(err),
    )


def scan_tls(target: str):
    findings: list[dict] = []
    warnings: list[str] = []
    meta: dict[str, object] = {}

    host, port = _host_port(target)
    if not host:
        warnings.append(f"Could not parse a host from {target} for TLS inspection.")
        return findings, warnings, meta

    meta["tlsHost"] = host
    meta["tlsPort"] = port

    context = ssl.create_default_context()

    try:
        with socket.create_connection((host, port), timeout=HANDSHAKE_TIMEOUT) as sock:
            with context.wrap_socket(sock, server_hostname=host) as ssock:
                cert = ssock.getpeercert()
                proto = ssock.version() or "unknown"
                cipher = ssock.cipher()
    except ssl.SSLCertVerificationError as exc:
        # Verification failed: expired, self-signed, or hostname mismatch. The
        # error itself is the security signal.
        findings.append(_verify_failure_finding(exc))
        meta["tlsVerified"] = "false"
        return findings, warnings, meta
    except (ssl.SSLError, socket.timeout, ConnectionError, OSError) as exc:
        # Not a security finding on its own (refused/plain-HTTP/DNS) — a warning.
        warnings.append(f"Could not complete TLS handshake with {host}:{port}: {exc}")
        return findings, warnings, meta

    meta["tlsVerified"] = "true"
    meta["tlsVersion"] = proto
    if cipher:
        meta["tlsCipher"] = cipher[0]

    issuer = _name_tuple_to_str(cert.get("issuer", ()))
    subject = _name_tuple_to_str(cert.get("subject", ()))
    if issuer:
        meta["tlsIssuer"] = issuer

    not_after = cert.get("notAfter")
    if not_after:
        meta["tlsNotAfter"] = not_after
        expiry = _expiry_finding(not_after)
        if expiry:
            findings.append(expiry)

    # Obsolete negotiated protocol.
    if proto in WEAK_PROTOCOLS:
        findings.append(
            _finding(
                "tls.protocol.weak",
                "high",
                f"Server negotiated an obsolete protocol ({proto})",
                f"The handshake negotiated {proto}, which has known weaknesses and is "
                "deprecated by all major browsers.",
                recommendation="Disable TLS 1.1 and below; require TLS 1.2+ (prefer TLS 1.3).",
                evidence=proto,
            )
        )

    # Healthy certificate with nothing to flag → a reassuring info note.
    if not findings:
        findings.append(
            _finding(
                "tls.cert.valid",
                "info",
                "TLS certificate is valid and trusted",
                f"The certificate for {subject or host} is trusted, matches the host, and "
                f"is not near expiry. Negotiated {proto}.",
                evidence=f"issuer={issuer}; expires {not_after}" if not_after else f"issuer={issuer}",
            )
        )

    return findings, warnings, meta
