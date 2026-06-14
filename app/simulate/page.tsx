"use client";

/**
 * /simulate?target=<url> — the new-tab "Simulate Attacks" view.
 *
 * Opened by the Simulate button on the main scanner (app/page.tsx → window.open).
 * On mount it POSTs the target to /api/simulate, then drives a phase state
 * machine that feeds the cinematic orbital-siege 3D scene and renders the reused
 * severity donut, the reused 3D health tree, a live HUD, and a per-attack report.
 *
 * SAFETY: the probes are benign, non-destructive susceptibility checks (see
 * scanners/simulate.py). The siege scene is a dramatization, not real attacks.
 *
 * useSearchParams requires a <Suspense> boundary in the Next 15 app router, so
 * the page splits into a Suspense wrapper + an inner client component.
 */

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";

import type { SimulationResult, Severity } from "@/lib/simulateTypes";
import { VERDICT_ORDER } from "@/lib/simulateTypes";
import { SeverityPieChart } from "@/components/SeverityPieChart";
import { AttackResultRow } from "@/components/AttackResultRow";
import { SiegeErrorBoundary } from "@/components/simulation/SiegeErrorBoundary";
import { SiegeFallback } from "@/components/simulation/SiegeFallback";
import { SiegeHud } from "@/components/simulation/SiegeHud";
import type { BeamLane } from "@/components/simulation/useSiegeTimeline";
import type { SimAttack, SimPhase } from "@/components/simulation/siegeShared";
import { TreeErrorBoundary } from "@/components/tree/TreeErrorBoundary";
import { TreeFallback } from "@/components/tree/TreeFallback";

// R3F is client-only — load the siege scene and the tree without SSR (same
// pattern as RiskScoreCard's HealthTree).
const SiegeScene = dynamic(() => import("@/components/simulation/SiegeScene"), {
  ssr: false,
  loading: () => null,
});
const HealthTree = dynamic(() => import("@/components/tree/HealthTree"), {
  ssr: false,
  loading: () => null,
});

/** Page-level phase (a superset of the scene's SimPhase). */
type PagePhase = "idle" | "scanning" | "resolving" | "complete" | "error" | "no-target";

const EMPTY_COUNTS: Record<Severity, number> = {
  critical: 0,
  high: 0,
  medium: 0,
  low: 0,
  info: 0,
};

// Mirror of components/simulation/siegeShared.ts BEAM_STAGGER_MS / BEAM_TRAVEL_MS.
// The page flips resolving→complete after the scene's beams finish animating;
// both derive from the same stagger formula so they stay visually in sync.
const BEAM_STAGGER_MS = 700;
const BEAM_TRAVEL_MS = 900;

function resolveDurationMs(n: number): number {
  const stagger = Math.min(BEAM_STAGGER_MS, 12000 / Math.max(1, n));
  return Math.max(0, n - 1) * stagger + BEAM_TRAVEL_MS + 500; // last fire + travel + buffer
}

/** Map the page phase onto the 4-state union the scene understands. */
function scenePhase(phase: PagePhase): SimPhase {
  if (phase === "scanning") return "scanning";
  if (phase === "resolving") return "resolving";
  if (phase === "complete") return "complete";
  return "idle"; // error / no-target / idle
}

const DISCLAIMER =
  "Benign, non-destructive susceptibility probes only — a dramatized simulation for sites you own or are authorized to test. No real exploitation.";

function PulseDots() {
  return (
    <span className="flex gap-1" aria-hidden>
      <span className="h-2 w-2 rounded-full bg-[var(--color-forest-bright)] [animation:soft-pulse_1.2s_ease-in-out_infinite]" />
      <span className="h-2 w-2 rounded-full bg-[var(--color-forest-bright)] [animation:soft-pulse_1.2s_ease-in-out_infinite_0.2s]" />
      <span className="h-2 w-2 rounded-full bg-[var(--color-forest-bright)] [animation:soft-pulse_1.2s_ease-in-out_infinite_0.4s]" />
    </span>
  );
}

function SimulateInner() {
  const searchParams = useSearchParams();
  const target = searchParams.get("target");

  const [phase, setPhase] = useState<PagePhase>("idle");
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The scene exposes its stable, in-place-mutated lanes array; we keep a ref to
  // it and re-render on a light heartbeat while resolving so the HUD reveals
  // verdicts in lockstep with the beams.
  const lanesRef = useRef<BeamLane[]>([]);
  const [, setTick] = useState(0);

  const handleLanes = useMemo(
    () => (lanes: BeamLane[]) => {
      lanesRef.current = lanes;
    },
    [],
  );

  // Kick off the simulation on mount.
  useEffect(() => {
    if (!target) {
      setPhase("no-target");
      return;
    }

    const controller = new AbortController();
    let resolveTimer: ReturnType<typeof setTimeout> | undefined;

    setPhase("scanning");
    setError(null);
    setResult(null);

    (async () => {
      try {
        const res = await fetch("/api/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target }),
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Simulation failed.");
          setPhase("error");
          return;
        }
        const sim = data as SimulationResult;
        setResult(sim);
        setPhase("resolving");
        // Hold "resolving" while the beams animate, then settle to "complete".
        resolveTimer = setTimeout(
          () => setPhase("complete"),
          resolveDurationMs(sim.attacks.length),
        );
      } catch {
        if (controller.signal.aborted) return; // unmounted / tab closed
        setError("Network error — could not reach the simulator.");
        setPhase("error");
      }
    })();

    return () => {
      controller.abort();
      if (resolveTimer) clearTimeout(resolveTimer);
    };
  }, [target]);

  // HUD heartbeat: re-render ~7x/sec only while resolving (so the in-place lane
  // mutations surface), then stop.
  useEffect(() => {
    if (phase !== "resolving") return;
    const id = setInterval(() => setTick((t) => t + 1), 150);
    return () => clearInterval(id);
  }, [phase]);

  const attacks: SimAttack[] = result?.attacks ?? [];
  const showScene = phase === "scanning" || phase === "resolving" || phase === "complete";

  return (
    <main className="relative z-10 mx-auto min-h-screen w-full max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
      {/* Header: back link, title, target, safety disclaimer. */}
      <header className="card-rise glass-card mb-8 p-6 sm:p-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-muted)] transition-colors hover:text-[var(--color-forest)]"
        >
          <span aria-hidden>←</span> Back to scanner
        </Link>

        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[var(--color-text)]">
          Attack Simulation
        </h1>
        {target && (
          <p className="mt-1 truncate font-mono text-sm text-[var(--color-muted)]">
            {target}
          </p>
        )}

        <div
          className="mt-4 rounded-xl px-4 py-3 text-xs leading-relaxed"
          style={{
            backgroundColor: "color-mix(in srgb, var(--color-forest) 8%, transparent)",
            border: "1px solid color-mix(in srgb, var(--color-forest) 22%, transparent)",
            color: "var(--color-forest-dim)",
          }}
        >
          <span className="font-semibold">Safe simulation.</span> {DISCLAIMER}
        </div>
      </header>

      {/* No target */}
      {phase === "no-target" && (
        <div className="glass-card border-dashed p-10 text-center text-sm text-[var(--color-muted)]">
          No target provided. Start a simulation from the{" "}
          <Link
            href="/"
            className="underline decoration-[var(--color-forest-dim)] underline-offset-2 hover:decoration-[var(--color-forest-bright)]"
          >
            scanner
          </Link>
          .
        </div>
      )}

      {/* Error */}
      {phase === "error" && (
        <div
          className="glass-card p-5 text-sm"
          style={{
            borderColor: "color-mix(in srgb, var(--color-sev-critical) 30%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--color-sev-critical) 8%, transparent)",
            color: "var(--color-sev-critical)",
          }}
        >
          {error}{" "}
          <Link
            href="/"
            className="underline underline-offset-2"
          >
            Back to scanner
          </Link>
        </div>
      )}

      {showScene && (
        <>
          {/* Siege hero: 3D scene + live HUD side-by-side (stacked on mobile). */}
          <section className="card-rise glass-card mb-4 overflow-hidden p-4 sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row">
              <div className="relative h-[24rem] min-w-0 flex-1 sm:h-[30rem]" aria-hidden>
                <SiegeErrorBoundary
                  fallback={<SiegeFallback attacks={attacks} phase={scenePhase(phase)} />}
                >
                  <SiegeScene
                    attacks={attacks}
                    phase={scenePhase(phase)}
                    onLanes={handleLanes}
                  />
                </SiegeErrorBoundary>

                {phase === "scanning" && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-4 flex items-center justify-center gap-3 text-sm text-[var(--color-muted)]">
                    <PulseDots />
                    Probing target…
                  </div>
                )}
              </div>

              <div className="lg:w-80 lg:shrink-0">
                <SiegeHud attacks={attacks} lanes={lanesRef.current} phase={scenePhase(phase)} />
              </div>
            </div>
          </section>

          {/* Results: severity donut, reused health tree, then the full report. */}
          <div className="stagger grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {/* Health tree (reused), seeded by the same target. */}
            <section className="glass-card card-rise p-6">
              <header className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--color-text)]">
                  Health
                </h3>
                {result && (
                  <span className="rounded-md bg-[var(--color-surface-2)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
                    {result.risk.score}/100 · {result.risk.grade}
                  </span>
                )}
              </header>
              <div className="h-52 w-full sm:h-64" aria-hidden>
                {result && target ? (
                  <TreeErrorBoundary fallback={<TreeFallback grade={result.risk.grade} />}>
                    <HealthTree score={result.risk.score} target={target} />
                  </TreeErrorBoundary>
                ) : (
                  <div className="flex h-full items-center justify-center gap-3 text-sm text-[var(--color-muted)]">
                    <PulseDots />
                    Assessing…
                  </div>
                )}
              </div>
            </section>

            {/* Severity donut (reused) — placeholder until results land. */}
            {result ? (
              <SeverityPieChart counts={result.risk.counts ?? EMPTY_COUNTS} />
            ) : (
              <section className="glass-card card-rise p-6">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--color-text)]">
                  Findings by Severity
                </h3>
                <div className="flex h-44 items-center justify-center gap-3 rounded-lg border border-dashed border-[var(--color-border)] text-sm text-[var(--color-muted)]">
                  <PulseDots />
                  Probing…
                </div>
              </section>
            )}

            {/* Verdict summary card. */}
            <section className="glass-card card-rise p-6">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--color-text)]">
                Verdicts
              </h3>
              {result ? (
                <ul className="flex flex-col gap-2">
                  {VERDICT_ORDER.map((v) => {
                    const count = result.attacks.filter((a) => a.verdict === v).length;
                    const color =
                      v === "vulnerable"
                        ? "var(--color-sev-critical)"
                        : v === "defended"
                          ? "var(--color-forest-bright)"
                          : "var(--color-accent)";
                    return (
                      <li key={v} className="flex items-center justify-between gap-3 text-sm">
                        <span className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: color }}
                            aria-hidden
                          />
                          <span className="capitalize text-[var(--color-muted)]">{v}</span>
                        </span>
                        <span className="font-medium text-[var(--color-text)]">{count}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex h-44 items-center justify-center gap-3 text-sm text-[var(--color-muted)]">
                  <PulseDots />
                  Probing…
                </div>
              )}
            </section>

            {/* Per-attack report (full width). */}
            <section className="glass-card card-rise p-5 md:col-span-2 xl:col-span-3">
              <header className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--color-text)]">
                  Attack Report
                </h3>
                {result && (
                  <span className="rounded-md bg-[var(--color-surface-2)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
                    {result.attacks.length} probes
                  </span>
                )}
              </header>
              {result ? (
                <div>
                  {result.attacks.map((a) => (
                    <AttackResultRow key={a.id} attack={a} />
                  ))}
                </div>
              ) : (
                <p className="flex items-center gap-3 text-sm text-[var(--color-muted)]">
                  <PulseDots />
                  Running the attack suite…
                </p>
              )}
            </section>

            {/* Scanner notes / warnings (full width). */}
            {result && result.warnings.length > 0 && (
              <section className="glass-card card-rise p-5 md:col-span-2 xl:col-span-3">
                <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                  Scanner notes
                </h3>
                <ul className="list-inside list-disc space-y-1 text-sm text-[var(--color-muted)]">
                  {result.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </>
      )}

      <footer className="mt-12 border-t border-[var(--color-border)] pt-5 text-xs text-[var(--color-muted)]">
        Defensive, read-only simulation. All probes are non-destructive,
        single-host, GET-only, and rate-limited.
      </footer>
    </main>
  );
}

function SimulateLoading() {
  return (
    <main className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl items-center justify-center px-5 py-12">
      <div className="glass-card flex items-center gap-3 p-8 text-sm text-[var(--color-muted)]">
        <PulseDots />
        Preparing simulation…
      </div>
    </main>
  );
}

export default function SimulatePage() {
  return (
    <Suspense fallback={<SimulateLoading />}>
      <SimulateInner />
    </Suspense>
  );
}
