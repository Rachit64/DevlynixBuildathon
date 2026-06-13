/**
 * POST /api/scan
 *
 * Body: { target: string }
 * Flow: detect target type → run Python scanner → compute risk → return ScanResult.
 *
 * Scanning runs in a Node subprocess, so this route is dynamic (no caching).
 */

import { NextResponse } from "next/server";

import { detectTarget, InvalidTargetError } from "@/lib/detectTarget";
import { runScan, ScanError } from "@/lib/scanRunner";
import { computeRisk } from "@/lib/riskScore";
import type { ScanResult } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
      { error: "Provide a 'target' URL or GitHub repo." },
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

  try {
    const output = await runScan(detected.type, detected.normalized);
    const result: ScanResult = { ...output, risk: computeRisk(output.findings) };
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof ScanError ? err.message : "Scan failed unexpectedly.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
