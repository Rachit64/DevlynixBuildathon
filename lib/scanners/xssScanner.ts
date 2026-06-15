import type { Finding } from "../types";

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_PARAM_PROBES = 10;
const USER_AGENT = "SilentCoder-Scanner/0.1 (+defensive security tooling)";

const MARKER = "dvXSS9173";
const PAYLOAD = `"'<${MARKER}>`;

function makeXSSFinding(
  fid: string,
  severity: "critical" | "high" | "medium" | "low" | "info",
  title: string,
  description: string,
  recommendation?: string,
  evidence?: string,
): Finding {
  return {
    id: fid,
    category: "xss",
    severity,
    title,
    description,
    recommendation,
    evidence,
  };
}

export async function scanXSS(target: string): Promise<{
  findings: Finding[];
  warnings: string[];
  meta: Record<string, string | number>;
}> {
  const findings: Finding[] = [];
  const warnings: string[] = [];
  const meta: Record<string, string | number> = {};

  let urlObj: URL;
  try {
    urlObj = new URL(target);
  } catch (err: any) {
    warnings.push(`Invalid target URL for XSS scan: ${target}`);
    return { findings, warnings, meta };
  }

  const params = Array.from(urlObj.searchParams.keys());

  if (params.length === 0) {
    meta["xssParamsProbed"] = 0;
    findings.push(
      makeXSSFinding(
        "xss.no-params",
        "info",
        "No query parameters to probe",
        "The URL has no query parameters, so no reflected-XSS surface was tested. Try a URL with parameters (e.g. ?q=test) to probe reflection.",
      ),
    );
    return { findings, warnings, meta };
  }

  let probed = 0;
  const reflectedParams: string[] = [];

  for (const name of params) {
    if (probed >= MAX_PARAM_PROBES) {
      warnings.push(`Stopped after ${MAX_PARAM_PROBES} parameter probes (request cap).`);
      break;
    }
    probed++;

    const probeUrl = new URL(target);
    probeUrl.searchParams.set(name, PAYLOAD);

    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const resp = await fetch(probeUrl.toString(), {
        method: "GET",
        headers: { "User-Agent": USER_AGENT },
        signal: controller.signal,
      });
      clearTimeout(timerId);

      const body = await resp.text();

      // Unescaped reflection: the raw "<marker>" appears verbatim
      if (body.includes(`<${MARKER}>`)) {
        reflectedParams.push(name);
        findings.push(
          makeXSSFinding(
            `xss.reflected.${name}`,
            "high",
            `Parameter '${name}' reflects input unescaped`,
            `The value of '${name}' was reflected into the response body without HTML-encoding, indicating a potential reflected-XSS sink.`,
            "Context-encode all user input before rendering it into HTML.",
            `<${MARKER}> found in response for param '${name}'`,
          ),
        );
      } else if (body.includes(MARKER)) {
        // Reflected but encoded — informational
        findings.push(
          makeXSSFinding(
            `xss.reflected-encoded.${name}`,
            "info",
            `Parameter '${name}' is reflected but encoded`,
            `The value of '${name}' appears in the response but seems HTML-encoded. This is generally safe but worth confirming.`,
          ),
        );
      }
    } catch (err: any) {
      clearTimeout(timerId);
      warnings.push(`Probe for param '${name}' failed: ${err?.message || err}`);
    }
  }

  meta["xssParamsProbed"] = probed;
  if (reflectedParams.length > 0) {
    meta["xssReflectedParams"] = reflectedParams.join(", ");
  }

  return { findings, warnings, meta };
}
