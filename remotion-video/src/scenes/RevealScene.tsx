import React from "react";
import { AbsoluteFill, Audio, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, TIMELINE } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_SMOOTH, fadeIn, scaleIn, slideIn, springPop, useCompoundExit } from "../utils/animations";

export const RevealScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useCompoundExit(frame, fps, TIMELINE.reveal.duration, 0.45);

  const headOp = fadeIn(frame, fps, 0.1, 0.45);
  const headY = slideIn(frame, fps, 0.1, -24, 0.45);
  const headBlur = blurIn(frame, fps, 0.1, 0.45, 8);

  const framePop = springPop(frame, fps, 0.25, { damping: 16, stiffness: 190, mass: 0.8 });
  const frameTilt = interpolate(framePop, [0, 1], [4, 0]);
  const frameBlur = blurIn(frame, fps, 0.25, 0.5, 10);
  const kenBurns = interpolate(frame, [0, TIMELINE.reveal.duration * fps], [1, 1.035], {
    extrapolateRight: "clamp",
    easing: EASE_SMOOTH,
  });

  // Switch ui-step1.png -> ui-step2.png at 6.0s
  const step2Progress = interpolate(frame, [5.8 * fps, 6.4 * fps], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_SMOOTH,
  });

  const c1Op = fadeIn(frame, fps, 1.8, 0.45);
  const c1X = slideIn(frame, fps, 1.8, 40, 0.5);
  const c1Blur = blurIn(frame, fps, 1.8, 0.45, 8);

  const c2Op = fadeIn(frame, fps, 6.2, 0.45);
  const c2X = slideIn(frame, fps, 6.2, 40, 0.5);
  const c2Blur = blurIn(frame, fps, 6.2, 0.45, 8);

  return (
    <AbsoluteFill
      style={{
        opacity: exit.opacity,
        transform: `scale(${exit.scale})`,
        filter: `blur(${exit.blur}px)`,
      }}
    >
      <Audio src={staticFile("vo-2.mp3")} />
      <MidnightBackdrop orbColor={COLORS.accent} lightSweepAtSec={6.0} />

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
          <h2 style={{ fontSize: 54, fontWeight: 800, color: COLORS.primary, margin: 0 }}>
            Meet <span style={{ color: COLORS.accent }}>Paytm StockBridge AI</span>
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
            REAL INVOICE + CONSENTED QR
          </div>
        </div>

        {/* Split Stage: Browser Bezel Left + Callout Rail Right */}
        <div style={{ display: "flex", gap: 36, flex: 1, alignItems: "center" }}>
          <div
            style={{
              flex: 1.55,
              height: 760,
              borderRadius: 24,
              background: "#0B1938",
              border: "1.5px solid rgba(56, 210, 255, 0.35)",
              padding: 12,
              boxShadow: "0 30px 80px rgba(0, 0, 0, 0.55)",
              overflow: "hidden",
              position: "relative",
              opacity: framePop,
              transform: `perspective(1200px) rotateY(${frameTilt}deg) scale(${0.92 + 0.08 * framePop})`,
              filter: `blur(${frameBlur}px)`,
            }}
          >
            <div style={{ width: "100%", height: "100%", borderRadius: 16, overflow: "hidden", position: "relative" }}>
              <Img
                src={staticFile("ui-step1.png")}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: "top center",
                  transform: `scale(${kenBurns}) translateX(${-step2Progress * 40}px)`,
                  opacity: 1 - step2Progress,
                }}
              />
              <Img
                src={staticFile("ui-step2.png")}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: "top center",
                  transform: `scale(${kenBurns}) translateX(${(1 - step2Progress) * 40}px)`,
                  opacity: step2Progress,
                }}
              />
            </div>
          </div>

          <div style={{ flex: 0.75, display: "flex", flexDirection: "column", gap: 26 }}>
            <div
              style={{
                opacity: c1Op,
                transform: `translateX(${c1X}px) scale(${scaleIn(frame, fps, 1.8, 0.94, 1, 0.45)})`,
                filter: `blur(${c1Blur}px)`,
                background: "rgba(255, 255, 255, 0.07)",
                border: "1px solid rgba(255, 255, 255, 0.16)",
                borderLeft: `6px solid ${COLORS.accent}`,
                borderRadius: 20,
                padding: "28px 30px",
              }}
            >
              <div style={{ fontSize: 28, fontWeight: 700, color: COLORS.accentBright, marginBottom: 8 }}>
                1. Invoice & Regional Voice
              </div>
              <div style={{ fontSize: 24, color: "#E2E8F0", lineHeight: 1.4 }}>
                OCR & speech AI extract line items, quantities, and verify suppliers.
              </div>
            </div>

            <div
              style={{
                opacity: c2Op,
                transform: `translateX(${c2X}px) scale(${scaleIn(frame, fps, 6.2, 0.94, 1, 0.45)})`,
                filter: `blur(${c2Blur}px)`,
                background: "rgba(255, 255, 255, 0.07)",
                border: "1px solid rgba(255, 255, 255, 0.16)",
                borderLeft: `6px solid ${COLORS.highlight}`,
                borderRadius: 20,
                padding: "28px 30px",
              }}
            >
              <div style={{ fontSize: 28, fontWeight: 700, color: "#34D399", marginBottom: 8 }}>
                2. 60-Day QR Pulse
              </div>
              <div style={{ fontSize: 24, color: "#E2E8F0", lineHeight: 1.4 }}>
                Consented UPI QR inflows compute a conservative ₹18,000 safe limit.
              </div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
