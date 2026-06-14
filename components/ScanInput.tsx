"use client";

import { useState, type FormEvent } from "react";

interface ScanInputProps {
  onScan: (target: string) => void;
  loading: boolean;
}

export function ScanInput({ onScan, loading }: ScanInputProps) {
  const [value, setValue] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = value.trim();
    if (trimmed && !loading) onScan(trimmed);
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
          className="flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-glass)] px-4 py-3 font-mono text-sm text-[var(--color-text)] outline-none backdrop-blur-sm transition-all duration-200 placeholder:text-[var(--color-muted)] focus:border-[var(--color-forest)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-forest)_22%,transparent)] disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || !value.trim()}
          className="group flex items-center justify-center gap-2 rounded-lg bg-[var(--color-forest-dim)] px-6 py-3 text-sm font-medium text-[var(--color-text)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--color-forest)] hover:shadow-[0_8px_22px_-8px_color-mix(in_srgb,var(--color-forest-bright)_75%,transparent)] active:translate-y-0 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none motion-reduce:transition-colors motion-reduce:hover:translate-y-0"
        >
          {loading && (
            <span
              className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--color-text)] border-t-transparent"
              aria-hidden
            />
          )}
          {loading ? "Scanning…" : "Scan"}
        </button>
      </div>
    </form>
  );
}
