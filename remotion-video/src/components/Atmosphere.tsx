import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../constants";

const PARTICLES = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  x: ((i * 173) % 1840) + 40,
  yBase: ((i * 251) % 980) + 50,
  size: (i % 3) * 2 + 3,
  speed: 18 + (i % 5) * 9,
  opacity: 0.14 + (i % 4) * 0.06,
}));

export const MidnightBackdrop: React.FC<{
  orbColor?: string;
  lightSweepAtSec?: number;
}> = ({ orbColor = COLORS.accent, lightSweepAtSec = 1.5 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const driftX = Math.sin(t * 0.4) * 45;
  const driftY = Math.cos(t * 0.35) * 30;
  const orbPulse = 1 + Math.sin(t * 1.1) * 0.07;

  const sweepX = interpolate(
    frame,
    [lightSweepAtSec * fps, (lightSweepAtSec + 1.4) * fps],
    [-600, 2200],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const sweepOpacity = interpolate(
    frame,
    [lightSweepAtSec * fps, (lightSweepAtSec + 0.7) * fps, (lightSweepAtSec + 1.4) * fps],
    [0, 0.18, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* Layer 1: Drifting radial gradient */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${55 + driftX * 0.08}% ${
            35 + driftY * 0.08
          }%, #0D2B6B 0%, ${COLORS.background} 70%)`,
        }}
      />

      {/* Layer 2: Subtle structural grid */}
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)",
          backgroundSize: "96px 96px",
        }}
      />

      {/* Layer 3: Floating glow orbs */}
      <div
        style={{
          position: "absolute",
          right: 120 + driftX,
          top: 120 + driftY,
          width: 560,
          height: 560,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${orbColor}38 0%, transparent 70%)`,
          filter: "blur(60px)",
          transform: `scale(${orbPulse})`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: -100 - driftX * 0.6,
          bottom: -120 - driftY * 0.6,
          width: 480,
          height: 480,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${COLORS.accent}22 0%, transparent 70%)`,
          filter: "blur(70px)",
        }}
      />

      {/* Layer 4: Ambient drifting particles */}
      {PARTICLES.map((p) => {
        const y = (p.yBase - t * p.speed + 1080) % 1080;
        return (
          <div
            key={p.id}
            style={{
              position: "absolute",
              left: p.x,
              top: y,
              width: p.size,
              height: p.size,
              borderRadius: "50%",
              backgroundColor: COLORS.accentBright,
              opacity: p.opacity,
            }}
          />
        );
      })}

      {/* Layer 6: Diagonal light sweep */}
      <div
        style={{
          position: "absolute",
          top: -200,
          left: sweepX,
          width: 280,
          height: 1500,
          background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.6), transparent)",
          transform: "rotate(22deg)",
          opacity: sweepOpacity,
          filter: "blur(18px)",
        }}
      />

      {/* Layer 7: Subtle film grain overlay */}
      <AbsoluteFill style={{ opacity: 0.035, mixBlendMode: "overlay" }}>
        <svg width="100%" height="100%">
          <filter id="grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
