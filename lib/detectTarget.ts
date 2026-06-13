/**
 * Classifies a raw user input string as either a GitHub repository or a plain URL.
 *
 * GitHub repos win when the host is github.com and the path has owner/repo,
 * otherwise we treat anything URL-shaped as a "url" target. Bare hostnames
 * (e.g. "example.com") are normalized to https://.
 */

export type TargetType = "url" | "repo";

export interface DetectedTarget {
  type: TargetType;
  /** Normalized target string passed to the scanner. */
  normalized: string;
}

export class InvalidTargetError extends Error {}

const GITHUB_HOSTS = new Set(["github.com", "www.github.com"]);

function normalizeUrl(raw: string): URL {
  const trimmed = raw.trim();
  // Add a scheme if the user pasted a bare host like "example.com".
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    return new URL(withScheme);
  } catch {
    throw new InvalidTargetError(`Could not parse "${raw}" as a URL.`);
  }
}

export function detectTarget(raw: string): DetectedTarget {
  if (!raw || !raw.trim()) {
    throw new InvalidTargetError("Target is empty.");
  }

  const url = normalizeUrl(raw);

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new InvalidTargetError("Only http/https targets are supported.");
  }

  if (GITHUB_HOSTS.has(url.hostname.toLowerCase())) {
    // Expect /owner/repo (extra path segments like /tree/main are tolerated).
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length >= 2) {
      const owner = segments[0];
      const repo = segments[1].replace(/\.git$/i, "");
      return {
        type: "repo",
        normalized: `https://github.com/${owner}/${repo}`,
      };
    }
    // github.com with no repo path → just scan it as a URL.
  }

  return { type: "url", normalized: url.toString() };
}
