import type { Finding } from "../types";
import type { AttackResult, SimulatorOutput, Verdict } from "../simulateTypes";
import { scanHeadersAndTransport } from "./headerScanner";
import { scanTLS } from "./tlsScanner";
import { scanXSS } from "./xssScanner";

const REQUEST_TIMEOUT_MS = 8000;
const MAX_TOTAL_REQUESTS = 20;
const USER_AGENT = "SilentCoder-Sim/0.1 (+defensive susceptibility probe; non-destructive)";

const DISCLAIMER =
  "These are SAFE, non-destructive susceptibility probes (benign payloads + " +
  "response analysis only) — no exploitation, flooding, or auth bypass. Use " +
  "only on targets you own or are authorized to test.";

const SEVERITY_RANK: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

const XSS_MARKER = "dvXSS9173";
const XSS_PAYLOAD = `"'<${XSS_MARKER}>`;

const SQLI_SIGNATURES = [
  /SQL syntax/i,
  /mysql_fetch/i,
  /ORA-\d{5}/i,
  /PostgreSQL.*ERROR/i,
  /SQLite3::/i,
  /ODBC SQL/i,
  /Unclosed quotation mark/i,
];

const REDIRECT_PARAMS = ["next", "url", "redirect", "return"];
const REDIRECT_PROBE_TARGET = "https://example.org/sc-probe";

const SENSITIVE_PATHS = [
  "/.git/config",
  "/.env",
  "/.well-known/security.txt",
  "/robots.txt",
  "/server-status",
];

const ATTACK_CLASS_TO_CATEGORY: Record<string, Finding["category"]> = {
  xss: "xss",
  sqli: "xss",
  transport: "transport",
  csrf: "transport",
  clickjacking: "headers",
  "open-redirect": "headers",
  "sensitive-path": "headers",
  "security-headers": "headers",
};

function getWorstSeverity(severities: string[]): Finding["severity"] {
  let worst: Finding["severity"] = "info";
  for (const sev of severities) {
    if ((SEVERITY_RANK[sev] ?? 99) < (SEVERITY_RANK[worst] ?? 99)) {
      worst = sev as Finding["severity"];
    }
  }
  return worst;
}

function makeAttackResult(
  aid: string,
  label: string,
  attackClass: AttackResult["attackClass"],
  verdict: Verdict,
  severity: Finding["severity"],
  description: string,
  payloadSummary: string,
  evidence?: string,
  recommendation?: string,
  reference?: string,
): AttackResult {
  return {
    id: aid,
    label,
    attackClass,
    verdict,
    severity,
    description,
    payloadSummary,
    evidence,
    recommendation,
    reference,
  };
}

function makeFindingFromAttack(attack: AttackResult): Finding {
  const severity = attack.verdict === "defended" ? "info" : attack.severity;
  return {
    id: attack.id,
    category: ATTACK_CLASS_TO_CATEGORY[attack.attackClass],
    severity,
    title: `${attack.label} — ${attack.verdict.charAt(0).toUpperCase() + attack.verdict.slice(1)}`,
    description: attack.description,
    recommendation: attack.recommendation,
    evidence: attack.evidence,
    reference: attack.reference,
  };
}

async function budgetFetch(
  url: string,
  options: RequestInit,
  budget: { val: number },
): Promise<Response | null> {
  if (budget.val <= 0) return null;
  budget.val--;

  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...options,
      headers: { "User-Agent": USER_AGENT, ...(options.headers || {}) },
      signal: controller.signal,
    });
    clearTimeout(id);
    return res;
  } catch {
    clearTimeout(id);
    throw new Error("fetch failed");
  }
}

export async function runSimulate(target: string): Promise<SimulatorOutput> {
  const warnings: string[] = [DISCLAIMER];
  const budget = { val: MAX_TOTAL_REQUESTS };

  // --- 1. Reuse scanHeadersAndTransport ---
  const headerScan = await scanHeadersAndTransport(target);
  warnings.push(...headerScan.warnings);
  budget.val--; // scanHeadersAndTransport made 1 request

  const attacks: AttackResult[] = [];

  // --- Probe 1: Security Headers ---
  const missingHeaders = headerScan.findings.filter(f => f.id.endsWith(".missing"));
  if (missingHeaders.length > 0) {
    const worst = getWorstSeverity(missingHeaders.map(f => f.severity));
    const names = missingHeaders.map(f => f.id.split(".")[1]);
    attacks.push(
      makeAttackResult(
        "attack.security-headers",
        "Security Headers",
        "security-headers",
        "vulnerable",
        worst,
        "Inspected the response headers for the standard set of defensive security headers (CSP, HSTS, X-Frame-Options, etc.).",
        "GET / (inspect response headers)",
        "Missing: " + names.join(", "),
        "Add the missing security headers; CSP and HSTS are the highest priority.",
        "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers",
      ),
    );
  } else {
    attacks.push(
      makeAttackResult(
        "attack.security-headers",
        "Security Headers",
        "security-headers",
        "defended",
        "info",
        "Inspected the response headers for the standard set of defensive security headers; all expected headers were present.",
        "GET / (inspect response headers)",
        "All expected security headers present.",
      ),
    );
  }

  // --- Probe 2: Clickjacking ---
  const xfoMissing = headerScan.findings.some(f => f.id === "header.x-frame-options.missing");
  const cspMissing = headerScan.findings.some(f => f.id === "header.content-security-policy.missing");
  if (xfoMissing && cspMissing) {
    attacks.push(
      makeAttackResult(
        "attack.clickjacking",
        "Clickjacking",
        "clickjacking",
        "vulnerable",
        "medium",
        "Checked whether the page can be framed by another origin. No X-Frame-Options header and no CSP frame-ancestors directive were found.",
        "GET / (inspect X-Frame-Options / CSP frame-ancestors)",
        "X-Frame-Options missing and no CSP frame-ancestors directive.",
        "Set X-Frame-Options: DENY or a CSP frame-ancestors directive.",
        "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-Frame-Options",
      ),
    );
  } else {
    attacks.push(
      makeAttackResult(
        "attack.clickjacking",
        "Clickjacking",
        "clickjacking",
        "defended",
        "info",
        "Checked whether the page can be framed by another origin. A framing control (X-Frame-Options or CSP frame-ancestors) appears to be in place.",
        "GET / (inspect X-Frame-Options / CSP frame-ancestors)",
        "Framing control present.",
      ),
    );
  }

  // --- Probe 3: Transport / TLS ---
  const transportFindings = headerScan.findings.filter(
    f => f.id === "transport.no-https" || f.id === "header.hsts.short" || f.id.startsWith("transport.cookie."),
  );
  const tlsScan = await scanTLS(target);
  warnings.push(...tlsScan.warnings);

  const noHttps = transportFindings.some(f => f.id === "transport.no-https");
  const badTls = tlsScan.findings.filter(f => f.id !== "tls.cert.valid" && f.severity !== "info");
  const reachable = tlsScan.findings.length > 0 || transportFindings.length > 0;

  if (noHttps || badTls.length > 0) {
    const sevPool = badTls.map(f => f.severity);
    if (noHttps) sevPool.push("high");
    const worst = getWorstSeverity(sevPool);
    const evParts = [];
    if (noHttps) evParts.push("served over plain HTTP");
    evParts.push(...badTls.map(f => f.id));
    evParts.push(...transportFindings.filter(f => f.id !== "transport.no-https").map(f => f.id));

    attacks.push(
      makeAttackResult(
        "attack.transport",
        "Transport / TLS",
        "transport",
        "vulnerable",
        worst,
        "Inspected the transport security posture: HTTPS usage, the TLS certificate/protocol, and cookie transport flags.",
        "GET / + one TLS handshake (read-only)",
        evParts.join("; ") || "transport weakness detected",
        "Serve all traffic over HTTPS with a valid certificate, modern TLS, and secure cookies.",
      ),
    );
  } else if (!reachable) {
    attacks.push(
      makeAttackResult(
        "attack.transport",
        "Transport / TLS",
        "transport",
        "inconclusive",
        "info",
        "Could not establish a connection to inspect transport security.",
        "GET / + one TLS handshake (read-only)",
        "host unreachable",
      ),
    );
  } else {
    attacks.push(
      makeAttackResult(
        "attack.transport",
        "Transport / TLS",
        "transport",
        "defended",
        "info",
        "Inspected the transport security posture: HTTPS is in use and the TLS certificate is valid with no transport weaknesses flagged.",
        "GET / + one TLS handshake (read-only)",
        "HTTPS in use; TLS certificate valid.",
      ),
    );
  }

  // --- Probe 4: CSRF SameSite ---
  try {
    const res = await budgetFetch(target, { method: "GET" }, budget);
    if (res === null) {
      attacks.push(
        makeAttackResult(
          "attack.csrf",
          "CSRF / SameSite",
          "csrf",
          "inconclusive",
          "info",
          "Inspected Set-Cookie flags for SameSite protection on session cookies.",
          "GET / (inspect Set-Cookie SameSite flag)",
          "request budget exhausted",
        ),
      );
    } else {
      const cookieHeaders = typeof res.headers.getSetCookie === "function" 
        ? res.headers.getSetCookie() 
        : [];

      if (cookieHeaders.length === 0) {
        attacks.push(
          makeAttackResult(
            "attack.csrf",
            "CSRF / SameSite",
            "csrf",
            "inconclusive",
            "info",
            "Inspected Set-Cookie flags for SameSite protection on session cookies.",
            "GET / (inspect Set-Cookie SameSite flag)",
            "no cookies set",
          ),
        );
      } else {
        const sessionLike = ["sess", "sid", "session", "auth", "token", "login", "csrf"];
        const weak: string[] = [];

        for (const cookieHeader of cookieHeaders) {
          const parts = cookieHeader.split(";").map(s => s.trim());
          if (parts.length === 0) continue;
          const cookiePair = parts[0];
          const eqIdx = cookiePair.indexOf("=");
          const cookieName = eqIdx > 0 ? cookiePair.slice(0, eqIdx) : cookiePair;

          const restLower = parts.slice(1).map(p => p.toLowerCase());
          const hasSameSite = restLower.some(p => p.startsWith("samesite"));
          const looksSession = sessionLike.some(k => cookieName.toLowerCase().includes(k));

          if (looksSession && !hasSameSite) {
            weak.push(cookieName);
          }
        }

        if (weak.length > 0) {
          attacks.push(
            makeAttackResult(
              "attack.csrf",
              "CSRF / SameSite",
              "csrf",
              "vulnerable",
              "medium",
              "A session-like cookie is set without the SameSite attribute, leaving it attachable to cross-site requests (CSRF surface).",
              "GET / (inspect Set-Cookie SameSite flag)",
              "Cookie(s) missing SameSite: " + weak.join(", "),
              "Set SameSite=Lax or Strict (plus Secure and HttpOnly) on session cookies.",
              "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Set-Cookie/SameSite",
            ),
          );
        } else {
          attacks.push(
            makeAttackResult(
              "attack.csrf",
              "CSRF / SameSite",
              "csrf",
              "defended",
              "info",
              "Inspected Set-Cookie flags; session cookies carry a SameSite attribute.",
              "GET / (inspect Set-Cookie SameSite flag)",
              "Session cookies set SameSite.",
            ),
          );
        }
      }
    }
  } catch (err: any) {
    warnings.push(`CSRF probe could not reach ${target}: ${err.message}`);
    attacks.push(
      makeAttackResult(
        "attack.csrf",
        "CSRF / SameSite",
        "csrf",
        "inconclusive",
        "info",
        "Inspected Set-Cookie flags for SameSite protection on session cookies.",
        "GET / (inspect Set-Cookie SameSite flag)",
        "host unreachable",
      ),
    );
  }

  // --- Probe 5: Reflected XSS ---
  const xssScan = await scanXSS(target);
  warnings.push(...xssScan.warnings);

  const reflected = xssScan.findings.filter(f => f.id.startsWith("xss.reflected."));
  const encoded = xssScan.findings.filter(f => f.id.startsWith("xss.reflected-encoded."));
  const noParams = xssScan.findings.some(f => f.id === "xss.no-params");
  const payloadSummary = `GET ?<param>=${XSS_PAYLOAD}`;

  if (reflected.length > 0) {
    const params = reflected.map(f => f.id.split("xss.reflected.", 2)[1]);
    attacks.push(
      makeAttackResult(
        "attack.xss",
        "Reflected XSS",
        "xss",
        "vulnerable",
        "high",
        "Injected a unique benign marker into each query parameter and found it reflected into the response unescaped (a reflected-XSS sink).",
        payloadSummary,
        "Unescaped reflection in param(s): " + params.join(", "),
        "Context-encode all user input before rendering it into HTML.",
        "https://owasp.org/www-community/attacks/xss/",
      ),
    );
  } else if (encoded.length > 0) {
    const params = encoded.map(f => f.id.split("xss.reflected-encoded.", 2)[1]);
    attacks.push(
      makeAttackResult(
        "attack.xss",
        "Reflected XSS",
        "xss",
        "defended",
        "info",
        "Injected a unique benign marker into each query parameter; reflected values were HTML-encoded, so no unescaped sink was found.",
        payloadSummary,
        "Encoded reflection in param(s): " + params.join(", "),
      ),
    );
  } else if (noParams) {
    attacks.push(
      makeAttackResult(
        "attack.xss",
        "Reflected XSS",
        "xss",
        "inconclusive",
        "info",
        "The URL has no query parameters, so there was no reflected-XSS surface to probe.",
        payloadSummary,
        "no query params to probe",
      ),
    );
  } else {
    attacks.push(
      makeAttackResult(
        "attack.xss",
        "Reflected XSS",
        "xss",
        "defended",
        "info",
        "Injected a unique benign marker into each query parameter; no unescaped reflection was observed.",
        payloadSummary,
        "No unescaped reflection observed.",
      ),
    );
  }

  // --- Probe 6: Open Redirect ---
  try {
    const urlObj = new URL(target);
    const params = Array.from(urlObj.searchParams.keys());
    let redirectParam = params.find(p => REDIRECT_PARAMS.includes(p));
    if (!redirectParam) redirectParam = "next";

    const probeUrl = new URL(target);
    probeUrl.searchParams.set(redirectParam, REDIRECT_PROBE_TARGET);
    const redirectPayloadSummary = `GET ?${redirectParam}=${REDIRECT_PROBE_TARGET} (redirect="manual")`;

    const res = await budgetFetch(probeUrl.toString(), { method: "GET", redirect: "manual" }, budget);

    if (res === null) {
      attacks.push(
        makeAttackResult(
          "attack.open-redirect",
          "Open Redirect",
          "open-redirect",
          "inconclusive",
          "info",
          "Supplied a benign offsite URL in a redirect parameter to see whether the server would redirect off-host.",
          redirectPayloadSummary,
          "request budget exhausted",
        ),
      );
    } else {
      const location = res.headers.get("Location") || "";
      const status = res.status;

      if (status >= 300 && status < 400 && location) {
        let locHost = "";
        try {
          locHost = new URL(location).hostname;
        } catch {
          // relative redirect
        }

        if (locHost.includes("example.org")) {
          attacks.push(
            makeAttackResult(
              "attack.open-redirect",
              "Open Redirect",
              "open-redirect",
              "vulnerable",
              "high",
              "The server issued a redirect to the attacker-supplied offsite URL without validation — an open-redirect.",
              redirectPayloadSummary,
              `Location: ${location}`,
              "Validate redirect targets against an allowlist of same-site paths.",
              "https://owasp.org/www-community/attacks/Open_redirect",
            ),
          );
        } else {
          attacks.push(
            makeAttackResult(
              "attack.open-redirect",
              "Open Redirect",
              "open-redirect",
              "defended",
              "info",
              "The server did not redirect to the attacker-supplied offsite target.",
              redirectPayloadSummary,
              `Redirect stayed on-host (Location: ${location}).`,
            ),
          );
        }
      } else {
        const evidence =
          status >= 200 && status < 300
            ? `No redirect issued (status ${status}).`
            : `No offsite redirect (status ${status}).`;
        attacks.push(
          makeAttackResult(
            "attack.open-redirect",
            "Open Redirect",
            "open-redirect",
            "defended",
            "info",
            "The server did not redirect to the attacker-supplied offsite target.",
            redirectPayloadSummary,
            evidence,
          ),
        );
      }
    }
  } catch (err: any) {
    warnings.push(`Open-redirect probe failed: ${err.message}`);
    attacks.push(
      makeAttackResult(
        "attack.open-redirect",
        "Open Redirect",
        "open-redirect",
        "inconclusive",
        "info",
        "Supplied a benign offsite URL in a redirect parameter to see whether the server would redirect off-host.",
        `GET ?redirect-param=${REDIRECT_PROBE_TARGET}`,
        "host unreachable",
      ),
    );
  }

  // --- Probe 7: Sensitive Path ---
  let sensitiveExposed: string[] = [];
  let robotsOk = false;
  let pathTimedOut = false;
  let pathProbed = 0;
  const pathPayloadSummary = "GET /.git/config, /.env, /.well-known/security.txt, /robots.txt, /server-status";

  try {
    const parsed = new URL(target);
    const base = `${parsed.protocol}//${parsed.host}`;

    for (const path of SENSITIVE_PATHS) {
      if (budget.val <= 0) {
        pathTimedOut = true;
        break;
      }
      const url = base + path;
      pathProbed++;

      try {
        const res = await budgetFetch(url, { method: "GET", redirect: "manual" }, budget);
        if (res === null) {
          pathTimedOut = true;
          break;
        }

        if (path === "/.git/config" || path === "/.env") {
          if (res.status === 200) {
            const body = await res.text();
            if (body.trim().length > 0) {
              sensitiveExposed.push(path);
            }
          }
        } else if (path === "/robots.txt" && res.status === 200) {
          robotsOk = true;
        }
      } catch (err: any) {
        warnings.push(`Sensitive-path probe for ${path} failed: ${err.message}`);
        pathTimedOut = true;
      }
    }

    if (sensitiveExposed.length > 0) {
      attacks.push(
        makeAttackResult(
          "attack.sensitive-path",
          "Sensitive File Exposure",
          "sensitive-path",
          "vulnerable",
          "high",
          "Requested a small set of well-known sensitive paths; a secret/config file was served with a 200 and a non-empty body.",
          pathPayloadSummary,
          sensitiveExposed.map(p => `${p} returned 200`).join("; "),
          "Block access to dotfiles and config paths (.git, .env) at the web server.",
          "https://owasp.org/www-community/vulnerabilities/Information_exposure_through_files",
        ),
      );
    } else if (pathTimedOut) {
      attacks.push(
        makeAttackResult(
          "attack.sensitive-path",
          "Sensitive File Exposure",
          "sensitive-path",
          "inconclusive",
          "info",
          "Requested a small set of well-known sensitive paths but could not complete every probe (timeout or budget).",
          pathPayloadSummary,
          `Probed ${pathProbed} path(s); some requests did not complete.`,
        ),
      );
    } else {
      const evidence = robotsOk
        ? "robots.txt present (expected); no sensitive files exposed."
        : "No sensitive files exposed.";
      attacks.push(
        makeAttackResult(
          "attack.sensitive-path",
          "Sensitive File Exposure",
          "sensitive-path",
          "defended",
          "info",
          "Requested a small set of well-known sensitive paths; no secret or config files were exposed.",
          pathPayloadSummary,
          evidence,
        ),
      );
    }
  } catch (err: any) {
    warnings.push(`Sensitive-path main wrapper failed: ${err.message}`);
    attacks.push(
      makeAttackResult(
        "attack.sensitive-path",
        "Sensitive File Exposure",
        "sensitive-path",
        "inconclusive",
        "info",
        "Requested a small set of well-known sensitive paths.",
        pathPayloadSummary,
        "host unreachable",
      ),
    );
  }

  // --- Probe 8: SQL Injection ---
  try {
    const urlObj = new URL(target);
    const params = Array.from(urlObj.searchParams.keys());
    if (params.length === 0) {
      attacks.push(
        makeAttackResult(
          "attack.sqli",
          "SQL Injection",
          "sqli",
          "inconclusive",
          "info",
          "The URL has no query parameters, so there was no injection surface to probe.",
          "GET ?<param>='",
          "no query params to probe",
        ),
      );
    } else {
      const name = params[0];
      const probeUrl = new URL(target);
      probeUrl.searchParams.set(name, "'");
      const sqliPayloadSummary = `GET ?${name}='`;

      const res = await budgetFetch(probeUrl.toString(), { method: "GET" }, budget);

      if (res === null) {
        attacks.push(
          makeAttackResult(
            "attack.sqli",
            "SQL Injection",
            "sqli",
            "inconclusive",
            "info",
            "Sent a single benign quote and scanned the response for SQL error signatures, but the request budget was exhausted.",
            sqliPayloadSummary,
            "request budget exhausted",
          ),
        );
      } else if (res.status >= 500) {
        attacks.push(
          makeAttackResult(
            "attack.sqli",
            "SQL Injection",
            "sqli",
            "inconclusive",
            "info",
            "Sent a single benign quote; the server returned a 5xx, which is not a reliable injection signal on its own.",
            sqliPayloadSummary,
            `server error (status ${res.status})`,
          ),
        );
      } else {
        const body = await res.text();
        let matchedSig = "";

        for (const sig of SQLI_SIGNATURES) {
          const match = body.match(sig);
          if (match) {
            matchedSig = match[0];
            break;
          }
        }

        if (matchedSig) {
          attacks.push(
            makeAttackResult(
              "attack.sqli",
              "SQL Injection",
              "sqli",
              "vulnerable",
              "high",
              "Sent a single benign quote into a parameter; the response leaked a database error message, indicating unsanitized input reaches a SQL query.",
              sqliPayloadSummary,
              `SQL error signature matched: ${matchedSig}`,
              "Use parameterized queries / prepared statements and suppress DB errors.",
              "https://owasp.org/www-community/attacks/SQL_Injection",
            ),
          );
        } else {
          attacks.push(
            makeAttackResult(
              "attack.sqli",
              "SQL Injection",
              "sqli",
              "defended",
              "info",
              "Sent a single benign quote into a parameter; no SQL error signatures appeared in the response.",
              sqliPayloadSummary,
              `No SQL error signatures (status ${res.status}).`,
            ),
          );
        }
      }
    }
  } catch (err: any) {
    warnings.push(`SQLi probe failed: ${err.message}`);
    attacks.push(
      makeAttackResult(
        "attack.sqli",
        "SQL Injection",
        "sqli",
        "inconclusive",
        "info",
        "Sent a single benign quote and scanned the response for SQL error signatures, but the request failed.",
        "GET ?<param>='",
        "host unreachable",
      ),
    );
  }

  const findings = attacks.map(makeFindingFromAttack);
  const requestsUsed = MAX_TOTAL_REQUESTS - budget.val;

  return {
    target,
    scannedAt: new Date().toISOString(),
    attacks,
    findings,
    warnings,
    meta: {
      probesRun: attacks.length,
      requestsUsed,
      reusedScanners: "headers,xss,tls",
    },
  };
}
