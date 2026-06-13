"use client";

/**
 * Non-WebGL fallback for the health tree: the original static grade box.
 * Shown while the 3D canvas loads (dynamic import) or if WebGL is unavailable,
 * so the score card always renders something meaningful and never crashes.
 */

const GRADE_COLOR: Record<string, string> = {
  A: "var(--color-sev-low)",
  B: "var(--color-forest-bright)",
  C: "var(--color-sev-medium)",
  D: "var(--color-sev-high)",
  F: "var(--color-sev-critical)",
};

export function TreeFallback({ grade }: { grade: string }) {
  const gradeColor = GRADE_COLOR[grade] ?? "var(--color-muted)";
  return (
    <div
      className="flex h-full w-full items-center justify-center rounded-xl text-5xl font-bold"
      style={{
        color: gradeColor,
        backgroundColor: `color-mix(in srgb, ${gradeColor} 10%, transparent)`,
        border: `1px solid color-mix(in srgb, ${gradeColor} 24%, transparent)`,
      }}
    >
      {grade}
    </div>
  );
}
