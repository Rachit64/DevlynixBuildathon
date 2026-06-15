import type { Finding } from "../types";

const REQUEST_TIMEOUT_MS = 15_000;
const USER_AGENT = "SilentCoder-Scanner/0.1 (+defensive security tooling)";
const GITHUB_API = "https://api.github.com";
const OSV_BATCH_URL = "https://api.osv.dev/v1/querybatch";
const OSV_VULN_URL = "https://api.osv.dev/v1/vulns";

interface Dependency {
  name: string;
  version: string;
  ecosystem: "npm" | "PyPI";
}

function makeDepFinding(
  fid: string,
  severity: "critical" | "high" | "medium" | "low" | "info",
  title: string,
  description: string,
  recommendation?: string,
  evidence?: string,
  reference?: string,
): Finding {
  return {
    id: fid,
    category: "dependencies",
    severity,
    title,
    description,
    recommendation,
    evidence,
    reference,
  };
}

function parseOwnerRepo(target: string): { owner: string; repo: string } | null {
  try {
    const urlObj = new URL(target);
    const segments = urlObj.pathname.split("/").filter(Boolean);
    if (segments.length < 2) return null;
    const owner = segments[0];
    const repo = segments[1].replace(".git", "");
    return { owner, repo };
  } catch {
    return null;
  }
}

function cleanNpmVersion(spec: string): string | null {
  const s = spec.trim();
  if (
    s.startsWith("git") ||
    s.startsWith("file:") ||
    s.startsWith("link:") ||
    s.startsWith("workspace:") ||
    s.startsWith("http")
  ) {
    return null;
  }
  const cleaned = s.replace(/^[~^>=<v\s]+/, "").split(" ")[0].trim();
  return /^\d+\.\d+/.test(cleaned) ? cleaned : null;
}

const PYPI_LINE = /^\s*([A-Za-z0-9_.\-]+)\s*(==)\s*([A-Za-z0-9_.\-]+)/;

function parseRequirements(text: string): { name: string; version: string }[] {
  const deps: { name: string; version: string }[] = [];
  for (let line of text.split(/\r?\n/)) {
    const commentIdx = line.indexOf("#");
    if (commentIdx >= 0) {
      line = line.slice(0, commentIdx);
    }
    line = line.trim();
    if (!line || line.startsWith("-")) continue;
    const match = line.match(PYPI_LINE);
    if (match) {
      deps.push({ name: match[1], version: match[3] });
    }
  }
  return deps;
}

async function fetchManifest(
  owner: string,
  repo: string,
  path: string,
  defaultBranch: string,
  token?: string,
): Promise<string | null> {
  const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/${path}`;
  const headers: Record<string, string> = { "User-Agent": USER_AGENT };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const resp = await fetch(rawUrl, { headers, signal: controller.signal });
    clearTimeout(id);
    if (resp.status === 200) {
      return await resp.text();
    }
  } catch {
    clearTimeout(id);
  }
  return null;
}

function mapOsvSeverity(detail: any): "critical" | "high" | "medium" | "low" | "info" {
  const dbSeverity = detail?.database_specific?.severity;
  if (typeof dbSeverity === "string") {
    const s = dbSeverity.toLowerCase();
    if (s === "critical" || s === "high") return "high";
    if (s === "moderate" || s === "medium") return "medium";
    if (s === "low") return "low";
  }
  return "high"; // Default
}

async function queryOsvBatch(deps: Dependency[]): Promise<{
  results: any[][];
  warnings: string[];
}> {
  const warnings: string[] = [];
  if (deps.length === 0) return { results: [], warnings };

  const body = {
    queries: deps.map(d => ({
      version: d.version,
      package: { name: d.name, ecosystem: d.ecosystem },
    })),
  };

  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let rawResults: any[] = [];
  try {
    const resp = await fetch(OSV_BATCH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": USER_AGENT },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(id);
    if (!resp.ok) {
      throw new Error(`HTTP status ${resp.status}`);
    }
    const data = await resp.json();
    rawResults = data.results || [];
  } catch (err: any) {
    clearTimeout(id);
    warnings.push(`OSV batch query failed: ${err?.message || err}`);
    return { results: deps.map(() => []), warnings };
  }

  // Fetch vuln details (cache details & respect detail budget of 25)
  const summaries: any[][] = [];
  const detailCache: Record<string, any> = {};
  let detailBudget = 25;

  for (const entry of rawResults) {
    const vulns = entry?.vulns || [];
    const entryVulns: any[] = [];

    for (const v of vulns) {
      const vid = v.id;
      if (!vid) continue;

      const summary: Record<string, any> = { id: vid, summary: "", severity: "medium" };

      if (!detailCache[vid] && detailBudget > 0) {
        detailBudget--;
        const detController = new AbortController();
        const detId = setTimeout(() => detController.abort(), REQUEST_TIMEOUT_MS);
        try {
          const dresp = await fetch(`${OSV_VULN_URL}/${vid}`, {
            headers: { "User-Agent": USER_AGENT },
            signal: detController.signal,
          });
          clearTimeout(detId);
          if (dresp.ok) {
            detailCache[vid] = await dresp.json();
          } else {
            detailCache[vid] = {};
          }
        } catch {
          clearTimeout(detId);
          detailCache[vid] = {};
        }
      }

      const detail = detailCache[vid] || {};
      if (detail && Object.keys(detail).length > 0) {
        summary.summary = detail.summary || (detail.details || "").slice(0, 160);
        summary.severity = mapOsvSeverity(detail);
      }
      entryVulns.push(summary);
    }
    summaries.push(entryVulns);
  }

  return { results: summaries, warnings };
}

export async function scanRepo(target: string): Promise<{
  findings: Finding[];
  warnings: string[];
  meta: Record<string, string | number>;
}> {
  const findings: Finding[] = [];
  const warnings: string[] = [];
  const meta: Record<string, string | number> = {};

  const ownerRepo = parseOwnerRepo(target);
  if (!ownerRepo) {
    warnings.push(`Could not parse owner/repo from ${target}.`);
    return { findings, warnings, meta };
  }

  const { owner, repo } = ownerRepo;
  meta["owner"] = owner;
  meta["repo"] = repo;

  const token = process.env.GITHUB_TOKEN;

  // Resolve default branch
  let defaultBranch = "main";
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "application/vnd.github+json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  try {
    const metaResp = await fetch(`${GITHUB_API}/repos/${owner}/${repo}`, {
      headers,
      signal: controller.signal,
    });
    clearTimeout(id);

    if (metaResp.status === 200) {
      const data = await metaResp.json();
      defaultBranch = data.default_branch || "main";
    } else if (metaResp.status === 404) {
      warnings.push(`Repository ${owner}/${repo} not found or is private.`);
      return { findings, warnings, meta };
    } else if (metaResp.status === 403) {
      warnings.push("GitHub API rate limit hit; set GITHUB_TOKEN to raise it.");
    }
  } catch (err: any) {
    clearTimeout(id);
    warnings.push(`GitHub API error: ${err?.message || err}`);
  }

  meta["defaultBranch"] = defaultBranch;

  const deps: Dependency[] = [];
  const manifestsFound: string[] = [];

  const manifestFiles = ["package.json", "requirements.txt"];
  for (const manifest of manifestFiles) {
    const text = await fetchManifest(owner, repo, manifest, defaultBranch, token);
    if (text === null) continue;

    manifestsFound.push(manifest);

    if (manifest === "package.json") {
      try {
        const pkg = JSON.parse(text);
        const sections = ["dependencies", "devDependencies"] as const;
        for (const section of sections) {
          const sectionDeps = pkg[section];
          if (sectionDeps && typeof sectionDeps === "object") {
            for (const [name, spec] of Object.entries(sectionDeps)) {
              const version = cleanNpmVersion(String(spec));
              if (version) {
                deps.push({ name, version, ecosystem: "npm" });
              } else {
                findings.push(
                  makeDepFinding(
                    `dep.unpinned.npm.${name}`,
                    "info",
                    `npm dependency '${name}' is not pinned to a concrete version`,
                    `'${name}' uses spec '${spec}', which can't be checked against OSV precisely.`,
                    "Pin dependencies (e.g. via a lockfile) for reproducible, auditable builds.",
                  ),
                );
              }
            }
          }
        }
      } catch {
        warnings.push("package.json could not be parsed.");
      }
    } else if (manifest === "requirements.txt") {
      const parsedDeps = parseRequirements(text);
      for (const d of parsedDeps) {
        deps.push({ name: d.name, version: d.version, ecosystem: "PyPI" });
      }
    }
  }

  meta["manifestsFound"] = manifestsFound.length > 0 ? manifestsFound.join(", ") : "none";
  meta["dependenciesChecked"] = deps.length;

  if (manifestsFound.length === 0) {
    findings.push(
      makeDepFinding(
        "dep.no-manifest",
        "info",
        "No supported dependency manifest found",
        "No package.json or requirements.txt was found on the default branch.",
      ),
    );
    return { findings, warnings, meta };
  }

  // --- OSV lookup ---
  const { results, warnings: osvWarnings } = await queryOsvBatch(deps);
  warnings.push(...osvWarnings);

  let vulnCount = 0;
  for (let i = 0; i < deps.length; i++) {
    const dep = deps[i];
    const vulns = results[i] || [];

    for (const v of vulns) {
      vulnCount++;
      findings.push(
        makeDepFinding(
          `dep.vuln.${dep.name}.${v.id}`,
          v.severity,
          `${dep.name}@${dep.version} — ${v.id}`,
          v.summary || `Known vulnerability ${v.id} affects ${dep.name}@${dep.version}.`,
          `Upgrade ${dep.name} to a patched version.`,
          `${dep.name}@${dep.version} (${dep.ecosystem})`,
          `https://osv.dev/vulnerability/${v.id}`,
        ),
      );
    }
  }

  meta["vulnerabilitiesFound"] = vulnCount;

  if (vulnCount === 0 && deps.length > 0) {
    findings.push(
      makeDepFinding(
        "dep.clean",
        "info",
        "No known vulnerabilities in checked dependencies",
        `Checked ${deps.length} pinned dependencies against OSV.dev with no known advisories.`,
      ),
    );
  }

  return { findings, warnings, meta };
}
