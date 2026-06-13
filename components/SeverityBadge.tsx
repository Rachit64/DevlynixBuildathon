import type { Severity } from "@/lib/types";

const SEVERITY_STYLES: Record<Severity, { label: string; color: string }> = {
  critical: { label: "Critical", color: "var(--color-sev-critical)" },
  high: { label: "High", color: "var(--color-sev-high)" },
  medium: { label: "Medium", color: "var(--color-sev-medium)" },
  low: { label: "Low", color: "var(--color-sev-low)" },
  info: { label: "Info", color: "var(--color-sev-info)" },
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  const { label, color } = SEVERITY_STYLES[severity];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium"
      style={{
        color,
        backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
        border: `1px solid color-mix(in srgb, ${color} 30%, transparent)`,
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden
      />
      {label}
    </span>
  );
}
