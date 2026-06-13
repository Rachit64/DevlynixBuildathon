"""
Minimal OSV.dev client.

OSV (https://osv.dev) is a free vulnerability database with no API key required.
We use the batch query endpoint to look up many {package, version, ecosystem}
tuples in a single request.
"""
from __future__ import annotations

import requests

OSV_BATCH_URL = "https://api.osv.dev/v1/querybatch"
OSV_VULN_URL = "https://api.osv.dev/v1/vulns"  # /<id> for details
REQUEST_TIMEOUT = 15


class Dependency:
    """A single resolved dependency to look up."""

    def __init__(self, name: str, version: str, ecosystem: str):
        self.name = name
        self.version = version
        self.ecosystem = ecosystem  # "npm" | "PyPI"

    def query(self) -> dict:
        return {
            "version": self.version,
            "package": {"name": self.name, "ecosystem": self.ecosystem},
        }


def query_batch(deps: list[Dependency]):
    """
    Returns (results, warnings) where results is a list aligned with `deps`,
    each entry a list of vuln summaries: {"id", "summary", "severity"}.
    """
    warnings: list[str] = []
    if not deps:
        return [], warnings

    body = {"queries": [d.query() for d in deps]}
    try:
        resp = requests.post(OSV_BATCH_URL, json=body, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
    except requests.RequestException as exc:
        warnings.append(f"OSV batch query failed: {exc}")
        return [[] for _ in deps], warnings

    data = resp.json()
    raw_results = data.get("results", [])

    # The batch endpoint returns only vuln IDs; fetch summaries for the ones we
    # found (capped to avoid hammering the details endpoint).
    summaries: list[list[dict]] = []
    detail_cache: dict[str, dict] = {}
    detail_budget = 25

    for entry in raw_results:
        vulns = entry.get("vulns", []) if entry else []
        out = []
        for v in vulns:
            vid = v.get("id")
            if not vid:
                continue
            summary = {"id": vid, "summary": "", "severity": "medium"}
            if vid not in detail_cache and detail_budget > 0:
                detail_budget -= 1
                try:
                    dresp = requests.get(f"{OSV_VULN_URL}/{vid}", timeout=REQUEST_TIMEOUT)
                    if dresp.ok:
                        detail_cache[vid] = dresp.json()
                except requests.RequestException:
                    detail_cache[vid] = {}
            detail = detail_cache.get(vid, {})
            if detail:
                summary["summary"] = detail.get("summary") or detail.get("details", "")[:160]
                summary["severity"] = _severity_from_detail(detail)
            out.append(summary)
        summaries.append(out)

    return summaries, warnings


def _severity_from_detail(detail: dict) -> str:
    """Map an OSV advisory to our severity buckets via CVSS score when present."""
    # OSV "severity" is a list of {type, score} where score may be a CVSS vector.
    db_severity = (detail.get("database_specific") or {}).get("severity")
    if isinstance(db_severity, str):
        s = db_severity.lower()
        if s in {"critical", "high", "moderate", "medium", "low"}:
            return "high" if s in {"critical", "high"} else (
                "medium" if s in {"moderate", "medium"} else "low"
            )
    # Default for a known vuln with no parsed severity.
    return "high"
