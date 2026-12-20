import React from "react";
import { AbsoluteFill, Audio, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_OUT_EXPO, fadeIn, scaleIn, slideIn, springPop, useCompoundExit } from "../utils/animations";

const FLOW_NODES = [
  { label: "Requested Order", val: "₹35,000", color: "#94A3B8" },
  { label: "AI Safe Ceiling", val: "₹18,000", color: COLORS.accentBright },
  { label: "Optimised Order", val: "₹28,000", color: "#34D399" },
];

export const KineticOptimiserScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useCompoundExit(frame, fps, 7.5, 0.4);

  const slam = springPop(frame, fps, 1.4, { damping: 12, stiffness: 260, mass: 0.65 });
  const screenOp = fadeIn(frame, fps, 0.2, 0.45);
  const screenX = slideIn(frame, fps, 0.2, 40, 0.5);
  const screenBlur = blurIn(frame, fps, 0.2, 0.45, 8);

  return (
    <AbsoluteFill
      style={{
        opacity: exit.opacity,
        transform: `scale(${exit.scale})`,
        filter: `blur(${exit.blur}px)`,
      }}
    >
      <Audio src={staticFile("s-vo-3.mp3")} />
      <MidnightBackdrop orbColor={COLORS.highlight} lightSweepAtSec={1.6} />

      <AbsoluteFill style={{ padding: "56px 84px", gap: 24, zIndex: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ fontSize: 50, fontWeight: 800, color: COLORS.primary, margin: 0 }}>
            Safe Order <span style={{ color: "#34D399" }}>Optimisation</span>
          </h2>
          <div
            style={{
              transform: `scale(${slam})`,
              opacity: slam,
              background: "rgba(16, 185, 129, 0.2)",
              border: "2px solid #34D399",
              color: "#34D399",
              fontSize: 30,
              fontWeight: 800,
              padding: "12px 28px",
              borderRadius: 16,
              boxShadow: "0 12px 45px rgba(16, 185, 129, 0.35)",
            }}
          >
            −28% BORROWING • SAVED ₹7,000
          </div>
        </div>

        <div style={{ display: "flex", gap: 36, flex: 1, alignItems: "center" }}>
          {/* Left: Vertical Data-Flow Nodes */}
          <div style={{ flex: 0.72, display: "flex", flexDirection: "column", gap: 24 }}>
            {FLOW_NODES.map((n, i) => {
              const delay = 0.35 + i * 0.25;
              const op = fadeIn(frame, fps, delay, 0.4);
              const y = slideIn(frame, fps, delay, 28, 0.45);
              const bl = blurIn(frame, fps, delay, 0.4, 8);
              return (
                <div
                  key={n.label}
                  style={{
                    opacity: op,
                    transform: `translateY(${y}px) scale(${scaleIn(frame, fps, delay, 0.94, 1, 0.45)})`,
                    filter: `blur(${bl}px)`,
                    background: "rgba(255,255,255,0.07)",
                    border: `1.5px solid ${n.color}55`,
                    borderRadius: 20,
                    padding: "26px 30px",
                  }}
                >
                  <div style={{ fontSize: 22, color: "#CBD5E1", fontWeight: 600 }}>{n.label}</div>
                  <div style={{ fontSize: 50, fontWeight: 800, color: n.color, marginTop: 4 }}>{n.val}</div>
                </div>
              );
            })}
          </div>

          {/* Right: Live Safe Order Optimisation UI */}
          <div
            style={{
              flex: 1.55,
              height: 760,
              borderRadius: 24,
              background: "#0B1938",
              border: "1.5px solid rgba(52, 211, 153, 0.45)",
              padding: 12,
              boxShadow: "0 30px 80px rgba(0, 0, 0, 0.55)",
              opacity: screenOp,
              transform: `translateX(${screenX}px)`,
              filter: `blur(${screenBlur}px)`,
              overflow: "hidden",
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
