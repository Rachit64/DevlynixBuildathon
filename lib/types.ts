/**
 * Shared contract between the Node orchestration layer and the Python scanners.
 *
 * The Python entrypoint (scanners/main.py) prints a single JSON object on stdout
 * that conforms to `ScannerOutput`. Node enriches it with a computed risk score
 * to produce the `ScanResult` returned to the browser.
 *
 * Keep this file in sync with the docstring at the top of scanners/main.py.
 */

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export type Category = "headers" | "dependencies" | "xss" | "transport" | "tls";

export interface Finding {
  /** Stable identifier for the check, e.g. "header.csp.missing". */
  id: string;
  category: Category;
  severity: Severity;
  title: string;
  /** Human-readable explanation of the issue. */
  description: string;
  /** Actionable fix guidance. */
  recommendation?: string;
  /** Optional evidence: the offending value, dependency@version, OSV id, etc. */
  evidence?: string;
  /** Optional reference URL (e.g. OSV advisory, MDN header docs). */
  reference?: string;
}

/** Raw shape emitted by scanners/main.py. */
export interface ScannerOutput {
  target: string;
  type: "url" | "repo";
  /** ISO timestamp set by the Python process. */
  scannedAt: string;
  findings: Finding[];
  /** Non-fatal warnings (rate limits, skipped checks, etc.). */
  warnings: string[];
  /** Scanner-level metadata (resolved URL, repo owner/name, deps counted...). */
  meta: Record<string, string | number>;
}

export type Grade = "A" | "B" | "C" | "D" | "F";

export interface RiskScore {
  /** 0–100, higher is safer. */
  score: number;
  grade: Grade;
  counts: Record<Severity, number>;
}

/** Final payload returned by /api/scan to the client. */
export interface ScanResult extends ScannerOutput {
  risk: RiskScore;
}

export const SEVERITY_ORDER: Severity[] = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
];

export const CATEGORY_LABELS: Record<Category, string> = {
  headers: "Security Headers",
  dependencies: "Dependencies",
  xss: "XSS Surface",
  transport: "Transport & Cookies",
  tls: "TLS Certificate",
};
