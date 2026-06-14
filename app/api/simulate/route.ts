/**
 * POST /api/simulate
 *
 * Body: { target: string }
 * Flow: detect target type → run the SAFE attack-simulation suite (Python
 * scanners/simulate.py) → compute risk → return SimulationResult.
 *
 * The "attacks" are benign, non-destructive susceptibility probes (see
 * scanners/simulate.py and lib/simulateTypes.ts) — the 3D scene is the
 * dramatization. Simulation is URL-only; GitHub repos have no live attack
 * surface and are rejected.
 *
 * Runs a Node subprocess, so this route is dynamic (no caching).
 */

import { NextResponse } from "next/server";

import { detectTarget, InvalidTargetError } from "@/lib/detectTarget";
import { runSimulate, SimulateError } from "@/lib/scanRunner";
import { computeRisk } from "@/lib/riskScore";
import type { SimulationResult } from "@/lib/simulateTypes";

export const dynamic = "force-dynamic";
export const maxDuration = 45; // must exceed the 30s Python kill in runSimulate

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const target = (body as { target?: unknown })?.target;
  if (typeof target !== "string" || !target.trim()) {
    return NextResponse.json(
      { error: "Provide a 'target' URL to simulate attacks against." },
      { status: 400 },
    );
  }

  let detected;
  try {
    detected = detectTarget(target);
  } catch (err) {
    if (err instanceof InvalidTargetError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }

  if (detected.type === "repo") {
    return NextResponse.json(
      { error: "Attack simulation only supports live URLs, not repositories." },
      { status: 400 },
    );
  }

  try {
    const output = await runSimulate(detected.normalized);
    const result: SimulationResult = { ...output, risk: computeRisk(output.findings) };
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof SimulateError ? err.message : "Simulation failed unexpectedly.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
