"use client";

import dynamic from "next/dynamic";

// app/layout.tsx is a server component and can't call dynamic(ssr:false)
// directly, so this thin client wrapper does the ssr:false dynamic import.
const ParticleField = dynamic(() => import("@/components/ParticleField"), {
  ssr: false,
});

export default function BackgroundField() {
  return <ParticleField />;
}
