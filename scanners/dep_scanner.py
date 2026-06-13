"""
GitHub repository dependency scanner.

Fetches dependency manifests from a public GitHub repo (unauthenticated, with
optional GITHUB_TOKEN to raise the rate limit), parses direct dependencies, and
looks them up against OSV.dev for known vulnerabilities.

Supports: package.json (npm), requirements.txt (PyPI).
"""
from __future__ import annotations

import json
import os
import re
from urllib.parse import urlparse

import requests

from osv import Dependency, query_batch

REQUEST_TIMEOUT = 15
USER_AGENT = "SilentCoder-Scanner/0.1 (+defensive security tooling)"
GITHUB_API = "https://api.github.com"

MANIFESTS = ["package.json", "requirements.txt"]


def _finding(fid, severity, title, description, recommendation=None, evidence=None, reference=None):
    f = {
        "id": fid,
        "category": "dependencies",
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


def _parse_owner_repo(target: str):
    parsed = urlparse(target)
    segments = [s for s in parsed.path.split("/") if s]
    if len(segments) < 2:
        return None, None
    return segments[0], segments[1].replace(".git", "")


def _gh_session():
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/vnd.github+json"})
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        session.headers["Authorization"] = f"Bearer {token}"
    return session


def _fetch_manifest(session, owner, repo, path, default_branch):
    """Fetch a raw file from the repo's default branch; return text or None."""
    raw_url = f"https://raw.githubusercontent.com/{owner}/{repo}/{default_branch}/{path}"
    try:
        resp = session.get(raw_url, timeout=REQUEST_TIMEOUT)
        if resp.status_code == 200:
            return resp.text
    except requests.RequestException:
        pass
    return None


_PYPI_LINE = re.compile(r"^\s*([A-Za-z0-9_.\-]+)\s*(==)\s*([A-Za-z0-9_.\-]+)")


def _parse_requirements(text: str):
    """Return list of (name, version) for pinned (==) requirements only."""
    deps = []
    for line in text.splitlines():
        line = line.split("#", 1)[0].strip()
        if not line or line.startswith("-"):
            continue
        m = _PYPI_LINE.match(line)
        if m:
            deps.append((m.group(1), m.group(3)))
    return deps


def _clean_npm_version(spec: str) -> str | None:
    """Strip range operators to a concrete version, or None if not pinnable."""
    spec = spec.strip()
    # Skip non-registry specs (git/file/workspace/url).
    if any(spec.startswith(p) for p in ("git", "file:", "link:", "workspace:", "http")):
        return None
    cleaned = spec.lstrip("^~>=< v").split(" ")[0]
    # Must look like a semver-ish version.
    return cleaned if re.match(r"^\d+\.\d+", cleaned) else None


def scan_repo(target: str):
    findings: list[dict] = []
    warnings: list[str] = []
    meta: dict[str, object] = {}

    owner, repo = _parse_owner_repo(target)
    if not owner or not repo:
        warnings.append(f"Could not parse owner/repo from {target}.")
        return findings, warnings, meta

    meta["owner"] = owner
    meta["repo"] = repo
    session = _gh_session()

    # Resolve default branch.
    default_branch = "main"
    try:
        meta_resp = session.get(f"{GITHUB_API}/repos/{owner}/{repo}", timeout=REQUEST_TIMEOUT)
        if meta_resp.status_code == 200:
            default_branch = meta_resp.json().get("default_branch", "main")
        elif meta_resp.status_code == 404:
            warnings.append(f"Repository {owner}/{repo} not found or is private.")
            return findings, warnings, meta
        elif meta_resp.status_code == 403:
            warnings.append("GitHub API rate limit hit; set GITHUB_TOKEN to raise it.")
    except requests.RequestException as exc:
        warnings.append(f"GitHub API error: {exc}")

    meta["defaultBranch"] = default_branch

    deps: list[Dependency] = []
    manifests_found = []

    for manifest in MANIFESTS:
        text = _fetch_manifest(session, owner, repo, manifest, default_branch)
        if text is None:
            continue
        manifests_found.append(manifest)

        if manifest == "package.json":
            try:
                pkg = json.loads(text)
            except json.JSONDecodeError:
                warnings.append("package.json could not be parsed.")
                continue
            for section in ("dependencies", "devDependencies"):
                for name, spec in (pkg.get(section) or {}).items():
                    version = _clean_npm_version(str(spec))
                    if version:
                        deps.append(Dependency(name, version, "npm"))
                    else:
                        findings.append(
                            _finding(
                                f"dep.unpinned.npm.{name}",
                                "info",
                                f"npm dependency '{name}' is not pinned to a concrete version",
                                f"'{name}' uses spec '{spec}', which can't be checked against OSV precisely.",
                                recommendation="Pin dependencies (e.g. via a lockfile) for reproducible, auditable builds.",
                            )
                        )

        elif manifest == "requirements.txt":
            for name, version in _parse_requirements(text):
                deps.append(Dependency(name, version, "PyPI"))

    meta["manifestsFound"] = ", ".join(manifests_found) if manifests_found else "none"
    meta["dependenciesChecked"] = len(deps)

    if not manifests_found:
        findings.append(
            _finding(
                "dep.no-manifest",
                "info",
                "No supported dependency manifest found",
                "No package.json or requirements.txt was found on the default branch.",
            )
        )
        return findings, warnings, meta

    # --- OSV lookup ---
    results, osv_warnings = query_batch(deps)
    warnings.extend(osv_warnings)

    vuln_count = 0
    for dep, vulns in zip(deps, results):
        for v in vulns:
            vuln_count += 1
            findings.append(
                _finding(
                    f"dep.vuln.{dep.name}.{v['id']}",
                    v.get("severity", "high"),
                    f"{dep.name}@{dep.version} — {v['id']}",
                    v.get("summary") or f"Known vulnerability {v['id']} affects {dep.name}@{dep.version}.",
                    recommendation=f"Upgrade {dep.name} to a patched version.",
                    evidence=f"{dep.name}@{dep.version} ({dep.ecosystem})",
                    reference=f"https://osv.dev/vulnerability/{v['id']}",
                )
            )

    meta["vulnerabilitiesFound"] = vuln_count
    if vuln_count == 0 and deps:
        findings.append(
            _finding(
                "dep.clean",
                "info",
                "No known vulnerabilities in checked dependencies",
                f"Checked {len(deps)} pinned dependencies against OSV.dev with no known advisories.",
            )
        )

    return findings, warnings, meta
