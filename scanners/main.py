#!/usr/bin/env python3
"""
Vulnerability scanner dispatcher.

Invoked by the Node orchestration layer (lib/scanRunner.ts) as:

    python scanners/main.py --type <url|repo> --target <target>

Prints a SINGLE JSON object on stdout conforming to the `ScannerOutput`
contract defined in lib/types.ts:

    {
      "target":    str,
      "type":      "url" | "repo",
      "scannedAt": ISO-8601 str,
      "findings":  [ Finding, ... ],
      "warnings":  [ str, ... ],
      "meta":      { str: str | number }
    }

A Finding is:

    {
      "id": str, "category": "headers"|"dependencies"|"xss"|"transport"|"tls",
      "severity": "critical"|"high"|"medium"|"low"|"info",
      "title": str, "description": str,
      "recommendation": str?, "evidence": str?, "reference": str?
    }

Safety: all probes are read-only / non-destructive, GET-only, single-host,
with hard request and time caps. This tool is for scanning targets you own.
Diagnostics go to stderr; stdout is reserved for the JSON document.
"""
from __future__ import annotations

import argparse
import datetime
import json
import sys
import traceback

from header_scanner import scan_headers_and_transport
from xss_scanner import scan_xss
from tls_scanner import scan_tls
from dep_scanner import scan_repo


def _now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def run(target_type: str, target: str) -> dict:
    findings: list[dict] = []
    warnings: list[str] = []
    meta: dict[str, object] = {}

    if target_type == "url":
        h_findings, h_warnings, h_meta = scan_headers_and_transport(target)
        findings.extend(h_findings)
        warnings.extend(h_warnings)
        meta.update(h_meta)

        x_findings, x_warnings, x_meta = scan_xss(target)
        findings.extend(x_findings)
        warnings.extend(x_warnings)
        meta.update(x_meta)

        t_findings, t_warnings, t_meta = scan_tls(target)
        findings.extend(t_findings)
        warnings.extend(t_warnings)
        meta.update(t_meta)

    elif target_type == "repo":
        r_findings, r_warnings, r_meta = scan_repo(target)
        findings.extend(r_findings)
        warnings.extend(r_warnings)
        meta.update(r_meta)
    else:
        raise ValueError(f"Unknown target type: {target_type!r}")

    return {
        "target": target,
        "type": target_type,
        "scannedAt": _now_iso(),
        "findings": findings,
        "warnings": warnings,
        "meta": meta,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Lightweight vulnerability scanner.")
    parser.add_argument("--type", required=True, choices=["url", "repo"])
    parser.add_argument("--target", required=True)
    args = parser.parse_args()

    try:
        result = run(args.type, args.target)
    except Exception as exc:  # noqa: BLE001 - emit a structured error, never crash silently
        traceback.print_exc(file=sys.stderr)
        result = {
            "target": args.target,
            "type": args.type,
            "scannedAt": _now_iso(),
            "findings": [],
            "warnings": [f"Scanner error: {exc}"],
            "meta": {"error": "true"},
        }

    json.dump(result, sys.stdout)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
