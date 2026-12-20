import React from "react";
import { AbsoluteFill, Audio, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_OUT_EXPO, EASE_SMOOTH, fadeIn, slideIn, springPop, useCompoundExit } from "../utils/animations";

const SOURCES = ["Invoice OCR", "Regional Voice", "60d UPI QR"];

export const UnifiedIntelligenceScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useCompoundExit(frame, fps, 9.0, 0.4);

  const headOp = fadeIn(frame, fps, 0.1, 0.4);
  const headY = slideIn(frame, fps, 0.1, -24, 0.45);
  const headBlur = blurIn(frame, fps, 0.1, 0.4, 8);

  const bezelPop = springPop(frame, fps, 0.25, { damping: 15, stiffness: 200, mass: 0.75 });
  const tilt = interpolate(bezelPop, [0, 1], [6, 1.5]);

  // Animated cursor clicks "Extract" at ~3.8s -> morphs ui-step1.png to ui-step2.png
  const cursorX = interpolate(frame, [2.6 * fps, 3.7 * fps], [1500, 1280], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT_EXPO,
  });
  const cursorY = interpolate(frame, [2.6 * fps, 3.7 * fps], [920, 740], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT_EXPO,
  });
  const cursorOp = interpolate(frame, [2.5 * fps, 2.8 * fps, 4.3 * fps, 4.7 * fps], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const uiSwap = interpolate(frame, [3.9 * fps, 4.5 * fps], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_SMOOTH,
  });

  const pulseX = ((frame * 14) % 420);

  return (
    <AbsoluteFill
      style={{
        opacity: exit.opacity,
        transform: `scale(${exit.scale})`,
        filter: `blur(${exit.blur}px)`,
      }}
    >
      <Audio src={staticFile("s-vo-2.mp3")} />
      <MidnightBackdrop orbColor={COLORS.accent} lightSweepAtSec={4.0} />

      <AbsoluteFill style={{ padding: "56px 84px", gap: 24, zIndex: 10 }}>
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
          <h2 style={{ fontSize: 50, fontWeight: 800, color: COLORS.primary, margin: 0 }}>
            Paytm StockBridge <span style={{ color: COLORS.accent }}>Intelligence</span>
          </h2>
          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 22,
              fontWeight: 700,
              color: COLORS.accentBright,
              background: "rgba(0, 186, 242, 0.14)",
              border: "1px solid rgba(56, 210, 255, 0.4)",
              padding: "10px 22px",
              borderRadius: 999,
            }}
          >
            LIVE DATA UNIFICATION
          </div>
        </div>

        <div style={{ display: "flex", gap: 36, flex: 1, alignItems: "center" }}>
          {/* Left: 3 Data-Flow Conduit Nodes */}
          <div style={{ flex: 0.65, display: "flex", flexDirection: "column", gap: 34, position: "relative" }}>
            {SOURCES.map((src, i) => {
              const op = fadeIn(frame, fps, 0.4 + i * 0.2, 0.4);
              const x = slideIn(frame, fps, 0.4 + i * 0.2, -40, 0.45);
              return (
                <div key={src} style={{ display: "flex", alignItems: "center", gap: 16, opacity: op, transform: `translateX(${x}px)` }}>
                  <div
                    style={{
                      flex: 1,
                      background: "rgba(255,255,255,0.07)",
                      border: "1px solid rgba(56,210,255,0.35)",
                      borderRadius: 16,
                      padding: "22px 26px",
                      fontSize: 25,
                      fontWeight: 700,
                      color: COLORS.primary,
                    }}
                  >
                    {src}
                  </div>
                  {/* Glowing Conduit Line */}
                  <div style={{ width: 90, height: 4, background: "rgba(56,210,255,0.2)", borderRadius: 4, overflow: "hidden", position: "relative" }}>
                    <div
                      style={{
                        position: "absolute",
                        left: (pulseX + i * 110) % 90 - 20,
                        width: 36,
                        height: 4,
                        background: COLORS.accentBright,
                        boxShadow: `0 0 12px ${COLORS.accentBright}`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: 3D-Tilted Browser Frame */}
          <div
            style={{
              flex: 1.65,
              height: 770,
              borderRadius: 24,
              background: "#0B1938",
              border: "1.5px solid rgba(56, 210, 255, 0.45)",
              padding: 12,
              boxShadow: "0 35px 90px rgba(0, 0, 0, 0.6)",
              transform: `perspective(1400px) rotateY(-${tilt}deg) scale(${0.92 + 0.08 * bezelPop})`,
              opacity: bezelPop,
              overflow: "hidden",
              position: "relative",
            }}
          >
            <div style={{ width: "100%", height: "100%", borderRadius: 16, overflow: "hidden", position: "relative", backgroundColor: "#F6F8FB" }}>
              <Img
                src={staticFile("ui-step1.png")}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  opacity: 1 - uiSwap,
                  transform: `scale(${1 + uiSwap * 0.04})`,
                }}
              />
              <Img
                src={staticFile("ui-step2.png")}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  opacity: uiSwap,
                  transform: `scale(${1.04 - uiSwap * 0.04})`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Animated Cursor */}
        <div
          style={{
            position: "absolute",
            left: cursorX,
            top: cursorY,
            opacity: cursorOp,
            width: 38,
            height: 38,
            borderRadius: "50%",
            background: "rgba(0, 186, 242, 0.35)",
            border: "3px solid #FFFFFF",
            boxShadow: "0 0 24px rgba(0, 186, 242, 0.9)",
            pointerEvents: "none",
          }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
