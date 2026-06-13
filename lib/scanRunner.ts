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
import type { TargetType } from "./detectTarget";

const SCANNERS_DIR = path.join(process.cwd(), "scanners");
const DEFAULT_TIMEOUT_MS = 45_000;

/** Prefer the project venv's Python; fall back to system python3. */
function resolvePython(): string {
  const venvPython = path.join(SCANNERS_DIR, ".venv", "bin", "python");
  if (fs.existsSync(venvPython)) return venvPython;
  return process.env.PYTHON_BIN || "python3";
}

export class ScanError extends Error {}

export function runScan(
  type: TargetType,
  target: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<ScannerOutput> {
  return new Promise((resolve, reject) => {
    const python = resolvePython();
    const script = path.join(SCANNERS_DIR, "main.py");

    const child = spawn(python, ["main.py", "--type", type, "--target", target], {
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
      reject(new ScanError(`Scan timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new ScanError(`Failed to launch scanner (${python} ${script}): ${err.message}`));
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      if (!stdout.trim()) {
        reject(
          new ScanError(
            `Scanner produced no output (exit ${code}). stderr: ${stderr.slice(0, 500)}`,
          ),
        );
        return;
      }

      try {
        const parsed = JSON.parse(stdout) as ScannerOutput;
        resolve(parsed);
      } catch {
        reject(
          new ScanError(
            `Could not parse scanner output as JSON. stderr: ${stderr.slice(0, 500)}`,
          ),
        );
      }
    });
  });
}
