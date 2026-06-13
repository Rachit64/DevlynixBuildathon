/**
 * Aggregates findings into an overall risk score and letter grade.
 *
 * The score is a 0–100 "safety" number (higher = safer). We sum weighted
 * severity penalties and map the penalty onto a diminishing curve so that the
 * first few serious findings move the needle a lot while a long tail of
 * info-level noise can't drive the score negative.
 */

import type { Finding, Grade, RiskScore, Severity } from "./types";
import { SEVERITY_ORDER } from "./types";

const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 10,
  high: 6,
  medium: 3,
  low: 1,
  info: 0,
};

function gradeFor(score: number): Grade {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 40) return "D";
  return "F";
}

function emptyCounts(): Record<Severity, number> {
  return { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
}

export function computeRisk(findings: Finding[]): RiskScore {
  const counts = emptyCounts();
  let penalty = 0;

  for (const f of findings) {
    counts[f.severity] += 1;
    penalty += SEVERITY_WEIGHT[f.severity];
  }

  // Diminishing-returns curve: penalty of 0 → 100, grows steep early then
  // flattens. 100 * (1 - penalty / (penalty + K)) keeps the result in (0, 100].
  const K = 12;
  const score =
    penalty === 0 ? 100 : Math.round(100 * (1 - penalty / (penalty + K)));

  return { score, grade: gradeFor(score), counts };
}

/** Sort findings by severity (critical first) for stable display. */
export function sortBySeverity(findings: Finding[]): Finding[] {
  const rank = (s: Severity) => SEVERITY_ORDER.indexOf(s);
  return [...findings].sort((a, b) => rank(a.severity) - rank(b.severity));
}
