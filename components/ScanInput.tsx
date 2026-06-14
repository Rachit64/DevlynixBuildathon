"use client";

import { useState, type FormEvent } from "react";

interface ScanInputProps {
  onScan: (target: string) => void;
  /** Optional: opens the attack-simulation view (a new tab) for the current target. */
  onSimulate?: (target: string) => void;
  loading: boolean;
}

export function ScanInput({ onScan, onSimulate, loading }: ScanInputProps) {
  const [value, setValue] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = value.trim();
    if (trimmed && !loading) onScan(trimmed);
  }

  // Synchronous so window.open keeps the user-gesture trust (no popup block).
  function handleSimulate() {
    const trimmed = value.trim();
    if (trimmed && !loading) onSimulate?.(trimmed);
  }

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="https://example.com  or  https://github.com/owner/repo"
          disabled={loading}
          spellCheck={false}
          autoComplete="off"
          className="flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 font-mono text-sm text-[var(--color-text)] outline-none transition-all duration-200 placeholder:text-[var(--color-muted)] focus:border-[var(--color-forest)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-forest)_22%,transparent)] disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || !value.trim()}
          className="group flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] px-6 py-3 text-sm font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:brightness-105 hover:shadow-[0_10px_24px_-8px_color-mix(in_srgb,var(--color-accent)_70%,transparent)] active:translate-y-0 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none motion-reduce:transition-colors motion-reduce:hover:translate-y-0"
        >
          {loading && (
            <span
              className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--color-text)] border-t-transparent"
              aria-hidden
            />
          )}
          {loading ? "Scanning…" : "Scan"}
        </button>

        {onSimulate && (
          <button
            type="button"
            onClick={handleSimulate}
            disabled={loading || !value.trim()}
            title="Open a new tab and run a benign, cinematic attack simulation against this URL"
            aria-label="Simulate attacks against this target in a new tab"
            className="group flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[color-mix(in_srgb,var(--color-forest)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-forest)_8%,transparent)] px-6 py-3 text-sm font-semibold text-[var(--color-forest)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[color-mix(in_srgb,var(--color-forest)_14%,transparent)] hover:shadow-[0_10px_24px_-8px_color-mix(in_srgb,var(--color-forest)_50%,transparent)] active:translate-y-0 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none motion-reduce:transition-colors motion-reduce:hover:translate-y-0"
          >
            <svg
              viewBox="0 0 16 16"
              className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:rotate-90 motion-reduce:transition-none motion-reduce:group-hover:rotate-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              aria-hidden
            >
              <circle cx="8" cy="8" r="2.1" />
              <ellipse cx="8" cy="8" rx="6.4" ry="2.7" />
              <ellipse cx="8" cy="8" rx="6.4" ry="2.7" transform="rotate(60 8 8)" />
            </svg>
            Simulate Attacks
          </button>
        )}
      </div>
    </form>
  );
}
