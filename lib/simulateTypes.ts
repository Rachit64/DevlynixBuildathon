/**
 * Shared contract for the "Simulate Attacks" feature.
 *
 * The Python entrypoint (scanners/simulate.py) prints a single JSON object on
 * stdout that conforms to `SimulatorOutput`. Node enriches it with a computed
 * risk score (lib/riskScore.ts, reused unchanged) to produce `SimulationResult`,
 * the payload returned by POST /api/simulate and consumed by app/simulate/page.tsx.
 *
 * Keep this file in sync with the docstring at the top of scanners/simulate.py.
 *
 * SAFETY: the "attacks" are SAFE, non-destructive susceptibility probes — benign
 * payloads + response analysis only. The "simulation" is the 3D dramatization
 * (components/simulation/*), never real offensive action.
 *
 * The findings[] array is DERIVED from attacks[] on the Python side so the
 * existing computeRisk(), SeverityPieChart, and HealthTree all work UNCHANGED.
 */

import type { Severity, Finding, RiskScore, Grade } from "./types";

export type { Severity, Finding, RiskScore, Grade };

/** Outcome of a single probe: did the target hold, fall, or stay ambiguous. */
export type Verdict = "defended" | "vulnerable" | "inconclusive";

/** The attack classes the suite dramatizes (each a benign susceptibility probe). */
export type AttackClass =
  | "xss"
  | "sqli"
  | "clickjacking"
  | "open-redirect"
  | "sensitive-path"
  | "csrf"
  | "security-headers"
  | "transport";

export interface AttackResult {
  /** Stable identifier, e.g. "attack.xss". */
  id: string;
  /** Human title shown in the HUD / beam tooltip, e.g. "Reflected XSS". */
  label: string;
  attackClass: AttackClass;
  /** Drives the 3D outcome: pierce (red) | deflect (green) | glance (amber). */
  verdict: Verdict;
  /** Beam / flare tint; "info" when defended. */
  severity: Severity;
  /** Plain-language description of what was probed. */
  description: string;
  /** The benign payload that was sent, e.g. `GET ?q="'<dvXSS9173>`. */
  payloadSummary: string;
  /** The response signal behind the verdict. */
  evidence?: string;
  recommendation?: string;
  reference?: string;
  /** Optional per-probe wall time (currently unused by the scene). */
  durationMs?: number;
}

/** EXACT raw JSON shape emitted by scanners/simulate.py. */
export interface SimulatorOutput {
  target: string;
  /** ISO timestamp set by the Python process. */
  scannedAt: string;
  /** One entry per probe, always present (>= 8 typical). */
  attacks: AttackResult[];
  /** Derived from attacks[]; powers computeRisk / pie / tree. */
  findings: Finding[];
  /** Non-fatal warnings; warnings[0] is the safety disclaimer. */
  warnings: string[];
  /** Simulator metadata (probesRun, requestsUsed, reusedScanners...). */
  meta: Record<string, string | number>;
}

/** Final payload returned by /api/simulate to the client. */
export interface SimulationResult extends SimulatorOutput {
  /** = computeRisk(findings). */
  risk: RiskScore;
}

/**
 * Verdict → literal hex, mirroring the @theme tokens in app/globals.css (WebGL
 * and the report badges can't read CSS vars). Keep in sync with the tokens:
 *   vulnerable  → --color-sev-critical (#dc2626)
 *   defended    → --color-forest-bright (#22c55e)
 *   inconclusive→ --color-accent amber (#d97706)
 */
export const VERDICT_HEX: Record<Verdict, string> = {
  vulnerable: "#dc2626",
  defended: "#22c55e",
  inconclusive: "#d97706",
};

/** Display order: surface the dangerous verdicts first. */
export const VERDICT_ORDER: Verdict[] = ["vulnerable", "inconclusive", "defended"];

export const VERDICT_LABELS: Record<Verdict, string> = {
  vulnerable: "Vulnerable",
  defended: "Defended",
  inconclusive: "Inconclusive",
};

export const ATTACK_CLASS_LABELS: Record<AttackClass, string> = {
  xss: "Reflected XSS",
  sqli: "SQL Injection",
  clickjacking: "Clickjacking",
  "open-redirect": "Open Redirect",
  "sensitive-path": "Sensitive File Exposure",
  csrf: "CSRF / SameSite",
  "security-headers": "Security Headers",
  transport: "Transport / TLS",
};
