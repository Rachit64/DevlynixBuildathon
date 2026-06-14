"use client";

import { useEffect, useRef } from "react";

/**
 * Interactive constellation network particle background (2D canvas).
 *
 * Deliberately a 2D canvas (NOT WebGL) so it doesn't compete with the R3F /
 * three.js scenes elsewhere in the app for a WebGL context. All colors are
 * read from the "Organic Biophilic" CSS tokens at runtime via getComputedStyle
 * (canvas can't reference CSS vars), with literal-hex fallbacks that MIRROR the
 * tokens for the first paint. All motion is gated behind prefers-reduced-motion.
 */

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  spark: boolean;
};

// Literal-hex fallbacks that MIRROR the --color-* tokens (canvas can't read CSS vars).
const FALLBACK_FOREST_BRIGHT = "#22c55e"; // --color-forest-bright (points)
const FALLBACK_ACCENT = "#d97706"; // --color-accent (sparks, amber)
const FALLBACK_FOREST = "#15803d"; // --color-forest (links)

// Tuning constants — kept subtle so text/glass cards stay crisp (WCAG-AA).
const BASE_LINK_ALPHA = 0.18;
const CURSOR_LINK_ALPHA = 0.35;
const MAX_POINT_ALPHA = 0.55;
const CURSOR_RADIUS = 180;
const SPARK_RATIO = 1 / 9; // ~1 in 9 particles is a "spark"
const CURSOR_PULL = 0.0; // gentle nudge toward cursor (effectively off by default)

function readColor(varName: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
  return v.length > 0 ? v : fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function particleCount(w: number, h: number, density: number): number {
  return clamp(Math.round(((w * h) / 22000) * density), 36, 110);
}

function makeParticle(w: number, h: number): Particle {
  const angle = Math.random() * Math.PI * 2;
  // speed ~0.12..0.35 px/s (in CSS px-per-second; integrated with dt below)
  const speed = 0.12 + Math.random() * 0.23;
  return {
    x: Math.random() * w,
    y: Math.random() * h,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: 0.8 + Math.random() * 1.4,
    spark: Math.random() < SPARK_RATIO,
  };
}

export default function ParticleField({
  density = 1,
  className,
}: {
  density?: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // ---- mutable state captured by the closures below ----
    let particles: Particle[] = [];
    let width = 0;
    let height = 0;
    let dpr = 1;
    let last = 0;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const mouse = { x: 0, y: 0, active: false };

    const colors = {
      point: FALLBACK_FOREST_BRIGHT,
      spark: FALLBACK_ACCENT,
      link: FALLBACK_FOREST,
    };
    const refreshColors = () => {
      colors.point = readColor("--color-forest-bright", FALLBACK_FOREST_BRIGHT);
      colors.spark = readColor("--color-accent", FALLBACK_ACCENT);
      colors.link = readColor("--color-forest", FALLBACK_FOREST);
    };

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const measure = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr); // all subsequent math is in CSS px
    };

    const syncParticleCount = () => {
      const target = particleCount(width, height, density);
      if (particles.length < target) {
        while (particles.length < target)
          particles.push(makeParticle(width, height));
      } else if (particles.length > target) {
        particles.length = target; // trim, keep existing
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      const LINK_DIST = clamp(width / 12, 110, 150);

      // ---- spatial grid so linking isn't O(n^2)-heavy ----
      const cell = LINK_DIST;
      const cols = Math.max(1, Math.ceil(width / cell));
      const rows = Math.max(1, Math.ceil(height / cell));
      const grid: number[][] = new Array(cols * rows);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const cx = clamp(Math.floor(p.x / cell), 0, cols - 1);
        const cy = clamp(Math.floor(p.y / cell), 0, rows - 1);
        const idx = cy * cols + cx;
        (grid[idx] ??= []).push(i);
      }

      // ---- particle-to-particle links (neighbouring cells only) ----
      ctx.lineWidth = 1;
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        const cx = clamp(Math.floor(a.x / cell), 0, cols - 1);
        const cy = clamp(Math.floor(a.y / cell), 0, rows - 1);
        for (let gy = cy - 1; gy <= cy + 1; gy++) {
          if (gy < 0 || gy >= rows) continue;
          for (let gx = cx - 1; gx <= cx + 1; gx++) {
            if (gx < 0 || gx >= cols) continue;
            const bucket = grid[gy * cols + gx];
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k++) {
              const j = bucket[k];
              if (j <= i) continue; // each pair once
              const b = particles[j];
              const dx = a.x - b.x;
              const dy = a.y - b.y;
              const d = Math.hypot(dx, dy);
              if (d >= LINK_DIST) continue;
              ctx.globalAlpha = BASE_LINK_ALPHA * (1 - d / LINK_DIST);
              ctx.strokeStyle = colors.link;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }
      }

      // ---- cursor links + point brightening ----
      const nearCursor = new Set<number>();
      if (mouse.active) {
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const dx = p.x - mouse.x;
          const dy = p.y - mouse.y;
          const d = Math.hypot(dx, dy);
          if (d >= CURSOR_RADIUS) continue;
          nearCursor.add(i);
          ctx.globalAlpha = CURSOR_LINK_ALPHA * (1 - d / CURSOR_RADIUS);
          ctx.strokeStyle = colors.link;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.stroke();
        }
      }

      // ---- points ----
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const highlighted = nearCursor.has(i);
        ctx.globalAlpha = highlighted ? MAX_POINT_ALPHA : MAX_POINT_ALPHA * 0.7;
        ctx.fillStyle = p.spark ? colors.spark : colors.point;
        ctx.beginPath();
        ctx.arc(p.x, p.y, highlighted ? p.r * 1.4 : p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
    };

    const step = (now: number) => {
      const dt = clamp((now - last) / 1000, 0, 0.05);
      last = now;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        // gentle pull toward the cursor (CURSOR_PULL defaults to 0 = off)
        if (mouse.active && CURSOR_PULL > 0) {
          const dx = mouse.x - p.x;
          const dy = mouse.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d < CURSOR_RADIUS && d > 0.0001) {
            p.x += (dx / d) * CURSOR_PULL * dt;
            p.y += (dy / d) * CURSOR_PULL * dt;
          }
        }
        // drift (scaled by dt; vx/vy are px-per-second)
        p.x += p.vx * dt * 60;
        p.y += p.vy * dt * 60;
        // wrap-around at edges (not bounce)
        if (p.x < -2) p.x = width + 2;
        else if (p.x > width + 2) p.x = -2;
        if (p.y < -2) p.y = height + 2;
        else if (p.y > height + 2) p.y = -2;
      }

      draw();
      rafRef.current = requestAnimationFrame(step);
    };

    const startLoop = () => {
      if (motionQuery.matches) {
        // reduced motion: a single static frame, no autonomous animation
        draw();
        return;
      }
      cancelAnimationFrame(rafRef.current);
      last = performance.now();
      rafRef.current = requestAnimationFrame(step);
    };

    const stopLoop = () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };

    // ---- listeners ----
    const onMouseMove = (e: MouseEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
      // reduced motion has no rAF loop, so redraw on cursor move (throttled to a frame)
      if (motionQuery.matches && rafRef.current === 0) {
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = 0;
          draw();
        });
      }
    };
    const onMouseLeave = () => {
      mouse.active = false;
      if (motionQuery.matches) draw();
    };
    const onBlur = () => {
      mouse.active = false;
      if (motionQuery.matches) draw();
    };

    const onResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        measure();
        syncParticleCount();
        if (motionQuery.matches) {
          draw();
        } else {
          last = performance.now();
        }
      }, 150);
    };

    const onVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        last = performance.now();
        startLoop();
      }
    };

    const onMotionChange = () => {
      stopLoop();
      startLoop();
    };

    // ---- init ----
    refreshColors();
    measure();
    syncParticleCount();
    startLoop();

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseleave", onMouseLeave);
    window.addEventListener("blur", onBlur);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    motionQuery.addEventListener("change", onMotionChange);

    return () => {
      stopLoop();
      if (resizeTimer) clearTimeout(resizeTimer);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseleave", onMouseLeave);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, [density]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={className}
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        zIndex: 0,
        pointerEvents: "none",
      }}
    />
  );
}
