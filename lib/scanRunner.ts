/**
 * Orchestrates target scans and safe attack simulations using native TypeScript modules.
 *
 * Replaces the subprocess spawning logic with direct imports to eliminate
 * serverless execution constraints and runtime dependency issues.
 */

import { scanHeadersAndTransport } from "./scanners/headerScanner";
import { scanXSS } from "./scanners/xssScanner";
import { scanTLS } from "./scanners/tlsScanner";
import { scanRepo } from "./scanners/depScanner";
import { runSimulate as tsRunSimulate } from "./scanners/simulateScanner";
import type { ScannerOutput } from "./types";
import type { SimulatorOutput } from "./simulateTypes";
import type { TargetType } from "./detectTarget";

export class ScanError extends Error {}
export class SimulateError extends Error {}

export async function runScan(
  type: TargetType,
  target: string,
): Promise<ScannerOutput> {
  try {
    if (type === "url") {
      const [headersRes, xssRes, tlsRes] = await Promise.all([
        scanHeadersAndTransport(target),
        scanXSS(target),
        scanTLS(target),
      ]);

      const findings = [...headersRes.findings, ...xssRes.findings, ...tlsRes.findings];
      const warnings = [...headersRes.warnings, ...xssRes.warnings, ...tlsRes.warnings];
      const meta = {
        ...headersRes.meta,
        ...xssRes.meta,
        ...tlsRes.meta,
      };

      return {
        target,
        type: "url",
        scannedAt: new Date().toISOString(),
        findings,
        warnings,
        meta,
      };
    } else if (type === "repo") {
      const repoRes = await scanRepo(target);
      return {
        target,
        type: "repo",
        scannedAt: new Date().toISOString(),
        findings: repoRes.findings,
        warnings: repoRes.warnings,
        meta: repoRes.meta,
      };
    } else {
      throw new Error(`Unknown target type: ${type}`);
    }
  } catch (err: any) {
    throw new ScanError(`Scan failed: ${err?.message || err}`);
  }
}

export async function runSimulate(target: string): Promise<SimulatorOutput> {
  try {
    return await tsRunSimulate(target);
  } catch (err: any) {
    throw new SimulateError(`Simulation failed: ${err?.message || err}`);
  }
}
