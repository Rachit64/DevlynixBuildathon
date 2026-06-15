import type { Finding } from "../types";

const REQUEST_TIMEOUT_MS = 10_000;
const USER_AGENT = "SilentCoder-Scanner/0.1 (+defensive security tooling)";

const EXPECTED_HEADERS: Record<string, { severity: "high" | "medium" | "low"; title: string; recommendation: string }> = {
  "content-security-policy": {
    severity: "high",
    title: "Content-Security-Policy header missing",
    recommendation: "Add a CSP to mitigate XSS and data-injection attacks.",
  },
  "strict-transport-security": {
    severity: "high",
    title: "Strict-Transport-Security (HSTS) header missing",
    recommendation: "Add HSTS with a long max-age to enforce HTTPS.",
  },
  "x-frame-options": {
    severity: "medium",
    title: "X-Frame-Options header missing",
    recommendation: "Set X-Frame-Options: DENY or use CSP frame-ancestors to prevent clickjacking.",
  },
  "x-content-type-options": {
    severity: "low",
    title: "X-Content-Type-Options header missing",
    recommendation: "Set X-Content-Type-Options: nosniff to stop MIME-type sniffing.",
  },
  "referrer-policy": {
    severity: "low",
    title: "Referrer-Policy header missing",
    recommendation: "Set a Referrer-Policy such as strict-origin-when-cross-origin.",
  },
  "permissions-policy": {
    severity: "low",
    title: "Permissions-Policy header missing",
    recommendation: "Restrict powerful browser features with a Permissions-Policy.",
  },
};

const HEADER_DOCS = "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers";

function makeHeaderFinding(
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
    category: "headers",
    severity,
    title,
    description,
    recommendation,
    evidence,
    reference,
  };
}

export async function scanHeadersAndTransport(target: string): Promise<{
  findings: Finding[];
  warnings: string[];
  meta: Record<string, string | number>;
}> {
  const findings: Finding[] = [];
  const warnings: string[] = [];
  const meta: Record<string, string | number> = {};

  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const resp = await fetch(target, {
      method: "GET",
      headers: { "User-Agent": USER_AGENT },
      signal: controller.signal,
    });
    clearTimeout(id);

    meta["finalUrl"] = resp.url;
    meta["statusCode"] = resp.status;

    // --- Security headers ---
    for (const [name, config] of Object.entries(EXPECTED_HEADERS)) {
      const headerVal = resp.headers.get(name);
      if (!headerVal) {
        findings.push(
          makeHeaderFinding(
            `header.${name}.missing`,
            config.severity,
            config.title,
            `The response did not include the ${name} header.`,
            config.recommendation,
            undefined,
            `${HEADER_DOCS}/${name.split("-").map(s => s.charAt(0).toUpperCase() + s.slice(1)).join("-")}`,
          ),
        );
      } else if (name === "strict-transport-security") {
        // Weak HSTS check: present but short max-age
        const hsts = headerVal.toLowerCase();
        if (hsts.includes("max-age")) {
          try {
            const match = hsts.match(/max-age\s*=\s*(\d+)/);
            if (match && match[1]) {
              const maxAge = parseInt(match[1], 10);
              if (maxAge < 15552000) {
                findings.push(
                  makeHeaderFinding(
                    "header.hsts.short",
                    "low",
                    "HSTS max-age is short",
                    `HSTS max-age is ${maxAge}s; consider at least 15552000 (180 days).`,
                    "Increase HSTS max-age duration to at least 180 days.",
                    headerVal,
                  ),
                );
              }
            }
          } catch {
            // Ignore parse errors
          }
        }
      }
    }

    // --- Transport ---
    if (resp.url.startsWith("http://")) {
      const finding = makeHeaderFinding(
        "transport.no-https",
        "high",
        "Site served over plain HTTP",
        "The final URL is not HTTPS; traffic can be intercepted.",
        "Serve all traffic over HTTPS and redirect HTTP to HTTPS.",
        resp.url,
      );
      finding.category = "transport";
      findings.push(finding);
    }

    if (target.startsWith("http://") && resp.url.startsWith("https://")) {
      meta["upgradedToHttps"] = "true";
    }

    // --- Cookies ---
    // fetch returns getSetCookie() to fetch multiple cookies
    const cookieHeaders = typeof resp.headers.getSetCookie === "function" 
      ? resp.headers.getSetCookie() 
      : [];

    for (const cookieHeader of cookieHeaders) {
      const parts = cookieHeader.split(";").map(s => s.trim());
      if (parts.length === 0) continue;

      const cookiePair = parts[0];
      const eqIdx = cookiePair.indexOf("=");
      const cookieName = eqIdx > 0 ? cookiePair.slice(0, eqIdx) : cookiePair;

      const restLower = parts.slice(1).map(p => p.toLowerCase());
      const isSecure = restLower.includes("secure");
      const isHttpOnly = restLower.includes("httponly");
      const hasSameSite = restLower.some(p => p.startsWith("samesite"));

      const problems: string[] = [];
      if (!isSecure) problems.push("missing Secure");
      if (!isHttpOnly) problems.push("missing HttpOnly");
      if (!hasSameSite) problems.push("missing SameSite");

      if (problems.length > 0) {
        const severity = isSecure ? "low" : "medium"; // medium if missing Secure
        const finding = makeHeaderFinding(
          `transport.cookie.${cookieName}`,
          severity,
          `Cookie '${cookieName}' has weak flags`,
          `Cookie '${cookieName}' is ${problems.join(", ")}.`,
          "Set Secure, HttpOnly, and SameSite on session cookies.",
        );
        finding.category = "transport";
        findings.push(finding);
      }
    }
  } catch (err: any) {
    clearTimeout(id);
    warnings.push(`Could not reach ${target}: ${err?.message || err}`);
  }

  meta["headersChecked"] = Object.keys(EXPECTED_HEADERS).length;
  return { findings, warnings, meta };
}
