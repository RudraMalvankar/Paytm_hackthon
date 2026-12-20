import React from "react";
import { AbsoluteFill, Audio, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_SMOOTH, fadeIn, slideIn, springPop, useCompoundExit } from "../utils/animations";

export const PitchSolutionScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useCompoundExit(frame, fps, 14.7, 0.45);

  const headOp = fadeIn(frame, fps, 0.1, 0.45);
  const headY = slideIn(frame, fps, 0.1, -24, 0.45);
  const headBlur = blurIn(frame, fps, 0.1, 0.45, 8);

  const slam = springPop(frame, fps, 1.0, { damping: 12, stiffness: 240, mass: 0.65 });
  const swap = interpolate(frame, [7.2 * fps, 7.8 * fps], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_SMOOTH,
  });

  return (
    <AbsoluteFill
      style={{
        opacity: exit.opacity,
        transform: `scale(${exit.scale})`,
        filter: `blur(${exit.blur}px)`,
      }}
    >
      <Audio src={staticFile("p-vo-3.mp3")} />
      <MidnightBackdrop orbColor={COLORS.highlight} lightSweepAtSec={7.4} />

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
            Safe Order Optimisation & <span style={{ color: "#34D399" }}>Lender Payout</span>
          </h2>
          <div
            style={{
              transform: `scale(${slam})`,
              opacity: slam,
              background: "rgba(16, 185, 129, 0.2)",
              border: "2px solid #34D399",
              color: "#34D399",
              fontSize: 26,
              fontWeight: 800,
              padding: "12px 26px",
              borderRadius: 16,
            }}
          >
            SAVED ₹7,000 • 28% LESS DEBT
          </div>
        </div>

        <div style={{ display: "flex", gap: 36, flex: 1, alignItems: "center" }}>
          {/* Left: Live UI Screen morphing Step 3 Optimiser -> Lender KFS & Payout */}
          <div
            style={{
              flex: 1.55,
              height: 760,
              borderRadius: 24,
              background: "#0B1938",
              border: "1.5px solid rgba(52, 211, 153, 0.45)",
              padding: 12,
              boxShadow: "0 30px 85px rgba(0, 0, 0, 0.55)",
              overflow: "hidden",
              position: "relative",
            }}
          >
            <div style={{ width: "100%", height: "100%", borderRadius: 16, overflow: "hidden", position: "relative", backgroundColor: "#F6F8FB" }}>
              <Img src={staticFile("ui-step3.png")} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", opacity: 1 - swap }} />
              <Img src={staticFile("ui-lender.png")} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", opacity: swap }} />
            </div>
          </div>

          {/* Right: 2 Key Outcome Cards */}
          <div style={{ flex: 0.72, display: "flex", flexDirection: "column", gap: 26 }}>
            <div
              style={{
                background: "rgba(255,255,255,0.07)",
                border: "1px solid rgba(52,211,153,0.4)",
                borderRadius: 20,
                padding: "28px 30px",
              }}
            >
              <div style={{ fontSize: 24, color: "#94A3B8", fontWeight: 600 }}>Order Rebuilt Within Budget</div>
              <div style={{ fontSize: 44, fontWeight: 800, color: "#34D399", marginTop: 6 }}>₹35,000 → ₹28,000</div>
              <div style={{ fontSize: 22, color: "#E2E8F0", marginTop: 8 }}>
                Protects essential staples; trims optional stock.
              </div>
            </div>

            <div
              style={{
                opacity: interpolate(frame, [6.5 * fps, 7.2 * fps], [0.45, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
                background: "rgba(255,255,255,0.07)",
                border: "1px solid rgba(56,210,255,0.4)",
                borderRadius: 20,
                padding: "28px 30px",
              }}
            >
              <div style={{ fontSize: 24, color: "#94A3B8", fontWeight: 600 }}>Regulated Partner Flow</div>
              <div style={{ fontSize: 36, fontWeight: 800, color: COLORS.accentBright, marginTop: 6 }}>KFS + Direct Payout</div>
              <div style={{ fontSize: 22, color: "#E2E8F0", marginTop: 8 }}>
                Bank/NBFC approves; daily QR auto-repayment.
              </div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
