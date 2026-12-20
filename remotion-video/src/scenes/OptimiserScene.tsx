import React from "react";
import { AbsoluteFill, Audio, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, TIMELINE } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_OUT_EXPO, fadeIn, scaleIn, slideIn, springPop, useCompoundExit } from "../utils/animations";

const BARS = [
  { name: "1. Toor Dal & Rice (Essential)", orig: "₹12k", opt: "₹12k", origW: 100, optW: 100 },
  { name: "2. Sunflower Oil (Essential)", orig: "₹10k", opt: "₹10k", origW: 83, optW: 83 },
  { name: "3. Biscuits & Tea (High Margin)", orig: "₹6k", opt: "₹4k", origW: 50, optW: 33 },
  { name: "4. Festival Dry Fruits", orig: "₹7k", opt: "₹2k", origW: 58, optW: 17 },
];

export const OptimiserScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useCompoundExit(frame, fps, TIMELINE.optimiser.duration, 0.45);

  const headOp = fadeIn(frame, fps, 0.1, 0.45);
  const headY = slideIn(frame, fps, 0.1, -24, 0.45);
  const headBlur = blurIn(frame, fps, 0.1, 0.45, 8);

  const pillPop = springPop(frame, fps, 1.1, { damping: 12, stiffness: 240, mass: 0.6 });
  const screenOp = fadeIn(frame, fps, 0.35, 0.5);
  const screenX = slideIn(frame, fps, 0.35, 50, 0.55);
  const screenBlur = blurIn(frame, fps, 0.35, 0.5, 10);

  return (
    <AbsoluteFill
      style={{
        opacity: exit.opacity,
        transform: `scale(${exit.scale})`,
        filter: `blur(${exit.blur}px)`,
      }}
    >
      <Audio src={staticFile("vo-3.mp3")} />
      <MidnightBackdrop orbColor={COLORS.highlight} lightSweepAtSec={1.4} />

      <AbsoluteFill style={{ padding: "64px 96px", gap: 28, zIndex: 10 }}>
        {/* Header */}
        <div
          style={{
            opacity: headOp,
            transform: `translateY(${headY}px)`,
            filter: `blur(${headBlur}px)`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <h2 style={{ fontSize: 52, fontWeight: 800, color: COLORS.primary, margin: 0 }}>
            Core Innovation: <span style={{ color: COLORS.accent }}>Safe Order Optimisation</span>
          </h2>
          <div
            style={{
              transform: `scale(${pillPop})`,
              opacity: pillPop,
              background: "rgba(16, 185, 129, 0.18)",
              border: "1.5px solid rgba(52, 211, 153, 0.65)",
              color: "#34D399",
              fontSize: 28,
              fontWeight: 800,
              padding: "14px 28px",
              borderRadius: 16,
              boxShadow: "0 12px 40px rgba(16, 185, 129, 0.25)",
            }}
          >
            Saved ₹7,000 • 28% Less Debt
          </div>
        </div>

        {/* Split: Animated SKU Bars Left + Live UI Right */}
        <div style={{ display: "flex", gap: 36, flex: 1, alignItems: "center" }}>
          <div
            style={{
              flex: 0.95,
              background: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              borderRadius: 24,
              padding: "34px 36px",
              display: "flex",
              flexDirection: "column",
              gap: 28,
            }}
          >
            {BARS.map((b, i) => {
              const delay = 0.6 + i * 0.16;
              const grow = interpolate(frame, [delay * fps, (delay + 0.65) * fps], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
                easing: EASE_OUT_EXPO,
              });
              return (
                <div key={b.name} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 23, fontWeight: 600 }}>
                    <span style={{ color: "#E2E8F0" }}>{b.name}</span>
                    <span style={{ color: COLORS.accentBright, fontVariantNumeric: "tabular-nums" }}>
                      {b.orig} → {b.opt}
                    </span>
                  </div>
                  <div style={{ height: 14, background: "rgba(255,255,255,0.1)", borderRadius: 999, overflow: "hidden" }}>
                    <div style={{ width: `${b.origW}%`, height: "100%", background: "#64748B", borderRadius: 999 }} />
                  </div>
                  <div style={{ height: 14, background: "rgba(0,186,242,0.12)", borderRadius: 999, overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${b.optW * grow}%`,
                        height: "100%",
                        background: `linear-gradient(90deg, ${COLORS.accent}, ${COLORS.highlight})`,
                        borderRadius: 999,
                      }}
                    />
                  </div>
                </div>
              );
            })}
            <div style={{ fontSize: 23, fontWeight: 700, color: "#CBD5E1", paddingTop: 6 }}>
              ₹35,000 → ₹28,000 Order • <span style={{ color: "#34D399" }}>₹18,000 Safe Loan</span>
            </div>
          </div>

          <div
            style={{
              flex: 1.25,
              height: 740,
              borderRadius: 24,
              background: "#0B1938",
              border: "1.5px solid rgba(56, 210, 255, 0.35)",
              padding: 12,
              boxShadow: "0 30px 80px rgba(0, 0, 0, 0.5)",
              overflow: "hidden",
              opacity: screenOp,
              transform: `translateX(${screenX}px) scale(${scaleIn(frame, fps, 0.35, 0.94, 1, 0.55)})`,
              filter: `blur(${screenBlur}px)`,
            }}
          >
            <Img
              src={staticFile("ui-step3.png")}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                backgroundColor: "#F6F8FB",
                borderRadius: 16,
              }}
            />
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
