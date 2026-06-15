/**
 * Spawns the Python scanner subprocess and parses its JSON output.
 *
 * The Python entrypoint prints exactly one JSON object (ScannerOutput) on
 * stdout; diagnostics go to stderr. We enforce a wall-clock timeout and kill
 * the process if it overruns, so a slow target can never hang the request.
 */

import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";

import type { ScannerOutput } from "./types";
import type { SimulatorOutput } from "./simulateTypes";
import type { TargetType } from "./detectTarget";

const SCANNERS_DIR = path.join(process.cwd(), "scanners");
const DEFAULT_TIMEOUT_MS = 45_000;
/** Simulation is URL-only and self-caps its request budget, so a tighter kill. */
const SIMULATE_TIMEOUT_MS = 30_000;

/** Prefer the project venv's Python; fall back to system python3. */
function resolvePython(): string {
  const venvPython = path.join(process.cwd(), ".venv", "bin", "python");
  if (fs.existsSync(venvPython)) return venvPython;
  return process.env.PYTHON_BIN || "python3";
}

export class ScanError extends Error {}
/** Distinct from ScanError so the route can word simulation failures clearly. */
export class SimulateError extends Error {}

/**
 * Spawn a Python scanner entrypoint and parse its single JSON stdout document.
 * Shared by runScan and runSimulate: enforces a wall-clock timeout, kills the
 * process if it overruns, and rejects with the supplied error type on
 * launch/no-output/parse failures.
 */
function spawnJson<T>(
  scriptArgs: string[],
  timeoutMs: number,
  makeError: (message: string) => Error,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const python = resolvePython();
    const script = path.join(SCANNERS_DIR, scriptArgs[0]);

    const child = spawn(python, scriptArgs, {
      cwd: SCANNERS_DIR,
      env: { ...process.env },
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      reject(makeError(`Timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(makeError(`Failed to launch scanner (${python} ${script}): ${err.message}`));
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      if (!stdout.trim()) {
        reject(
          makeError(`Scanner produced no output (exit ${code}). stderr: ${stderr.slice(0, 500)}`),
        );
        return;
      }

      try {
        resolve(JSON.parse(stdout) as T);
      } catch {
        reject(
          makeError(`Could not parse scanner output as JSON. stderr: ${stderr.slice(0, 500)}`),
        );
      }
    });
  });
}

export function runScan(
  type: TargetType,
  target: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<ScannerOutput> {
  return spawnJson<ScannerOutput>(
    ["main.py", "--type", type, "--target", target],
    timeoutMs,
    (m) => new ScanError(m),
  );
}

/**
 * Run the safe attack-simulation suite (scanners/simulate.py). URL-only; the
 * Python side self-limits its request budget, so a 30s kill is comfortable.
 */
export function runSimulate(
  target: string,
  timeoutMs: number = SIMULATE_TIMEOUT_MS,
): Promise<SimulatorOutput> {
  return spawnJson<SimulatorOutput>(
    ["simulate.py", "--target", target],
    timeoutMs,
    (m) => new SimulateError(m),
  );
}
