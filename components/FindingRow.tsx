import type { Finding } from "@/lib/types";
import { SeverityBadge } from "./SeverityBadge";

export function FindingRow({ finding }: { finding: Finding }) {
  return (
    <div className="border-t border-[var(--color-border)] py-3 first:border-t-0">
      <div className="flex items-start justify-between gap-3">
        <h4 className="text-sm font-medium text-[var(--color-text)]">{finding.title}</h4>
        <SeverityBadge severity={finding.severity} />
      </div>
      <p className="mt-1 text-sm leading-relaxed text-[var(--color-muted)]">
        {finding.description}
      </p>
      {finding.recommendation && (
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-forest-bright)]">
          → {finding.recommendation}
        </p>
      )}
      {finding.evidence && (
        <code className="mt-1.5 block overflow-x-auto rounded bg-[var(--color-bg)] px-2 py-1 font-mono text-xs text-[var(--color-muted)]">
          {finding.evidence}
        </code>
      )}
      {finding.reference && (
        <a
          href={finding.reference}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1.5 inline-block text-xs text-[var(--color-forest-bright)] underline decoration-[var(--color-forest-dim)] underline-offset-2 hover:decoration-[var(--color-forest-bright)]"
        >
          Reference ↗
        </a>
      )}
    </div>
  );
}
