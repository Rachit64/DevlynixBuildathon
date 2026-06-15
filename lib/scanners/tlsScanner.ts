import tls from "node:tls";
import type { Finding } from "../types";

const HANDSHAKE_TIMEOUT_MS = 10_000;
const WEAK_PROTOCOLS = new Set(["SSLv2", "SSLv3", "TLSv1", "TLSv1.1"]);

function makeTLSFinding(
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
    category: "tls",
    severity,
    title,
    description,
    recommendation,
    evidence,
    reference,
  };
}

function parseHostPort(target: string): { host: string; port: number } | null {
  try {
    const raw = target.includes("//") ? target : `https://${target}`;
    const urlObj = new URL(raw);
    const host = urlObj.hostname;
    if (!host) return null;
    const port = urlObj.port ? parseInt(urlObj.port, 10) : 443;
    return { host, port };
  } catch {
    return null;
  }
}

function formatPrincipal(principal: tls.PeerCertificate["issuer"] | tls.PeerCertificate["subject"]): string {
  if (!principal) return "";
  return principal.CN || principal.O || JSON.stringify(principal);
}

export function scanTLS(target: string): Promise<{
  findings: Finding[];
  warnings: string[];
  meta: Record<string, string | number>;
}> {
  return new Promise((resolve) => {
    const findings: Finding[] = [];
    const warnings: string[] = [];
    const meta: Record<string, string | number> = {};

    const hostPort = parseHostPort(target);
    if (!hostPort) {
      warnings.push(`Could not parse a host from ${target} for TLS inspection.`);
      return resolve({ findings, warnings, meta });
    }

    const { host, port } = hostPort;
    meta["tlsHost"] = host;
    meta["tlsPort"] = port;

    let resolved = false;

    const socket = tls.connect(
      {
        host,
        port,
        servername: host, // SNI
        rejectUnauthorized: false,
      },
      () => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timeoutId);

        const cert = socket.getPeerCertificate(true);
        const proto = socket.getProtocol() || "unknown";
        const cipher = socket.getCipher();

        if (!cert || Object.keys(cert).length === 0) {
          warnings.push(`Could not retrieve peer certificate from ${host}:${port}.`);
          socket.destroy();
          return resolve({ findings, warnings, meta });
        }

        const authError = socket.authorizationError;
        const authorized = socket.authorized;

        meta["tlsVerified"] = authorized ? "true" : "false";
        meta["tlsVersion"] = proto;
        if (cipher) {
          meta["tlsCipher"] = cipher.name;
        }

        const issuerStr = formatPrincipal(cert.issuer);
        const subjectStr = formatPrincipal(cert.subject);
        if (issuerStr) {
          meta["tlsIssuer"] = issuerStr;
        }

        // Parse expiry
        let notAfterDate: Date | null = null;
        if (cert.valid_to) {
          meta["tlsNotAfter"] = cert.valid_to;
          try {
            notAfterDate = new Date(cert.valid_to);
          } catch {
            // ignore date parsing errors
          }
        }

        // --- 1. Handle Verification Failure if unauthorized ---
        if (!authorized && authError) {
          const errMsg = typeof authError === "string" ? authError : String(authError);
          const errLower = errMsg.toLowerCase();

          if (errLower.includes("expired") || errLower.includes("cert_has_expired")) {
            findings.push(
              makeTLSFinding(
                "tls.cert.expired",
                "critical",
                "TLS certificate has expired",
                "The certificate failed verification because it has expired.",
                "Renew the certificate immediately and automate renewal.",
                errMsg,
              ),
            );
          } else if (
            errLower.includes("self signed") ||
            errLower.includes("self-signed") ||
            errLower.includes("depth_zero_self_signed_cert") ||
            errLower.includes("unable_to_verify_leaf_signature")
          ) {
            findings.push(
              makeTLSFinding(
                "tls.cert.self-signed",
                "high",
                "TLS certificate is self-signed or untrusted",
                "The certificate does not chain to a trusted root CA, so clients cannot verify the server's identity.",
                "Use a certificate issued by a publicly trusted CA.",
                errMsg,
              ),
            );
          } else if (
            errLower.includes("hostname mismatch") ||
            errLower.includes("altname_invalid") ||
            errLower.includes("doesn't match")
          ) {
            findings.push(
              makeTLSFinding(
                "tls.cert.hostname-mismatch",
                "high",
                "TLS certificate does not match the hostname",
                "The certificate is valid but was not issued for this hostname, so it fails identity verification.",
                "Install a certificate whose subject/SAN covers this hostname.",
                errMsg,
              ),
            );
          } else {
            findings.push(
              makeTLSFinding(
                "tls.cert.verify-failed",
                "high",
                "TLS certificate failed verification",
                "The certificate chain could not be verified against the trusted root store.",
                "Ensure the full certificate chain is served and chains to a trusted CA.",
                errMsg,
              ),
            );
          }

          socket.destroy();
          return resolve({ findings, warnings, meta });
        }

        // --- 2. Check Expiry Thresholds for Authorized Certificates ---
        if (notAfterDate) {
          const daysLeft = (notAfterDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
          if (daysLeft <= 0) {
            findings.push(
              makeTLSFinding(
                "tls.cert.expired",
                "critical",
                "TLS certificate has expired",
                `The certificate expired on ${cert.valid_to}. Browsers will block the site with a hard security error.`,
                "Renew the certificate immediately and automate renewal (e.g. ACME/Let's Encrypt).",
                `notAfter=${cert.valid_to}`,
              ),
            );
          } else if (daysLeft <= 14) {
            findings.push(
              makeTLSFinding(
                "tls.cert.expiring-soon",
                "high",
                "TLS certificate expires very soon",
                `The certificate expires on ${cert.valid_to} (~${Math.floor(daysLeft)} days). An expiry mid-flight causes an outage.`,
                "Renew now and verify automated renewal is working.",
                `notAfter=${cert.valid_to}`,
              ),
            );
          } else if (daysLeft <= 30) {
            findings.push(
              makeTLSFinding(
                "tls.cert.expiring",
                "medium",
                "TLS certificate expires within 30 days",
                `The certificate expires on ${cert.valid_to} (~${Math.floor(daysLeft)} days).`,
                "Schedule renewal and confirm automation is in place.",
                `notAfter=${cert.valid_to}`,
              ),
            );
          }
        }

        // --- 3. Check Obsolete Protocols ---
        if (WEAK_PROTOCOLS.has(proto)) {
          findings.push(
            makeTLSFinding(
              "tls.protocol.weak",
              "high",
              `Server negotiated an obsolete protocol (${proto})`,
              `The handshake negotiated ${proto}, which has known weaknesses and is deprecated by all major browsers.`,
              "Disable TLS 1.1 and below; require TLS 1.2+ (prefer TLS 1.3).",
              proto,
            ),
          );
        }

        // --- 4. Reassuring Info Note if Clean ---
        if (findings.length === 0) {
          findings.push(
            makeTLSFinding(
              "tls.cert.valid",
              "info",
              "TLS certificate is valid and trusted",
              `The certificate for ${subjectStr || host} is trusted, matches the host, and is not near expiry. Negotiated ${proto}.`,
              undefined,
              `issuer=${issuerStr}${cert.valid_to ? `; expires ${cert.valid_to}` : ""}`,
            ),
          );
        }

        socket.destroy();
        resolve({ findings, warnings, meta });
      },
    );

    socket.on("error", (err) => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timeoutId);
      warnings.push(`Could not complete TLS handshake with ${host}:${port}: ${err.message}`);
      socket.destroy();
      resolve({ findings, warnings, meta });
    });

    const timeoutId = setTimeout(() => {
      if (resolved) return;
      resolved = true;
      warnings.push(`Could not complete TLS handshake with ${host}:${port}: Timed out after ${HANDSHAKE_TIMEOUT_MS}ms.`);
      socket.destroy();
      resolve({ findings, warnings, meta });
    }, HANDSHAKE_TIMEOUT_MS);
  });
}
