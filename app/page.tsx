"use client";

import { useState } from "react";

import { ScanInput } from "@/components/ScanInput";
import { BentoGrid } from "@/components/BentoGrid";
import type { ScanResult } from "@/lib/types";

export default function Home() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleScan(target: string) {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Scan failed.");
      } else {
        setResult(data as ScanResult);
      }
    } catch {
      setError("Network error — could not reach the scanner.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
      <header className="card-rise glass-card mb-10 p-6 sm:p-8">
        <div className="flex items-center gap-2.5">
          <span
            className="h-3 w-3 rounded-full"
            style={{
              backgroundColor: "var(--color-forest)",
              boxShadow: "0 0 12px color-mix(in srgb, var(--color-forest-bright) 70%, transparent)",
            }}
            aria-hidden
          />
          <h1 className="text-lg font-semibold tracking-tight text-[var(--color-text)]">
            Silent Coder
          </h1>
          <span className="text-sm text-[var(--color-muted)]">/ Vulnerability Scanner</span>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--color-muted)]">
          Paste a live URL or a GitHub repository link. We check security headers,
          transport &amp; cookie hygiene, basic reflected-XSS surface, and known
          vulnerable dependencies (via OSV.dev), then classify the risk.
        </p>

        <div className="mt-6">
          <ScanInput onScan={handleScan} loading={loading} />
        </div>
      </header>

      <div className="mt-8">
        {loading && (
          <div className="glass-card flex items-center justify-center gap-3 p-8 text-center text-sm text-[var(--color-muted)]">
            <span className="flex gap-1" aria-hidden>
              <span className="h-2 w-2 rounded-full bg-[var(--color-forest-bright)] [animation:soft-pulse_1.2s_ease-in-out_infinite]" />
              <span className="h-2 w-2 rounded-full bg-[var(--color-forest-bright)] [animation:soft-pulse_1.2s_ease-in-out_infinite_0.2s]" />
              <span className="h-2 w-2 rounded-full bg-[var(--color-forest-bright)] [animation:soft-pulse_1.2s_ease-in-out_infinite_0.4s]" />
            </span>
            Running scan… this can take a few seconds for repositories.
          </div>
        )}

        {error && !loading && (
          <div
            className="glass-card p-5 text-sm"
            style={{
              borderColor: "color-mix(in srgb, var(--color-sev-critical) 30%, transparent)",
              backgroundColor: "color-mix(in srgb, var(--color-sev-critical) 8%, transparent)",
              color: "var(--color-sev-critical)",
            }}
          >
            {error}
          </div>
        )}

        {result && !loading && <BentoGrid result={result} />}

        {!result && !loading && !error && (
          <div className="glass-card border-dashed p-10 text-center text-sm text-[var(--color-muted)]">
            Results will appear here as a risk-classified report.
          </div>
        )}
      </div>

      <footer className="mt-12 border-t border-[var(--color-border)] pt-5 text-xs text-[var(--color-muted)]">
        Defensive, read-only scanning for targets you own. Probes are
        non-destructive and rate-limited.
      </footer>
    </main>
  );
}
