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
          className="flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 font-mono text-sm text-[var(--color-text)] placeholder:text-[var(--color-muted)] outline-none transition-colors focus:border-[var(--color-forest)] disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || !value.trim()}
          className="rounded-lg bg-[var(--color-forest-dim)] px-6 py-3 text-sm font-medium text-[var(--color-text)] transition-colors hover:bg-[var(--color-forest)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Scanning…" : "Scan"}
        </button>
      </div>
    </form>
  );
}
