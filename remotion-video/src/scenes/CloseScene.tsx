import React from "react";
import { AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, TIMELINE } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_OUT_EXPO, fadeIn, slideIn, springPop } from "../utils/animations";

export const CloseScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const ringProgress = interpolate(frame, [0.15 * fps, 1.3 * fps], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT_EXPO,
  });
  const ringScale = 0.3 + ringProgress * 2.0;
  const ringOpacity = interpolate(ringProgress, [0, 0.3, 1], [0, 0.75, 0]);

  const logoPop = springPop(frame, fps, 0.15, { damping: 12, stiffness: 220, mass: 0.7 });
  const brandOp = fadeIn(frame, fps, 0.4, 0.45);
  const brandY = slideIn(frame, fps, 0.4, 28, 0.5);
  const brandBlur = blurIn(frame, fps, 0.4, 0.45, 8);

  const tagOp = fadeIn(frame, fps, 0.75, 0.45);
  const tagY = slideIn(frame, fps, 0.75, 20, 0.45);
  const tagBlur = blurIn(frame, fps, 0.75, 0.45, 6);

  const teamOp = fadeIn(frame, fps, 1.15, 0.45);

  return (
    <AbsoluteFill>
      <Audio src={staticFile("vo-5.mp3")} />
      <MidnightBackdrop orbColor={COLORS.accent} lightSweepAtSec={1.0} />

      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          gap: 28,
          zIndex: 10,
          padding: "80px 140px",
        }}
      >
        {/* Expanding Shockwave Ring */}
        <div
          style={{
            position: "absolute",
            width: 240,
            height: 240,
            borderRadius: "50%",
            border: `3px solid ${COLORS.accentBright}`,
            transform: `scale(${ringScale})`,
            opacity: ringOpacity,
            pointerEvents: "none",
          }}
        />

        {/* SB Emblem */}
        <div
          style={{
            width: 132,
            height: 132,
            borderRadius: 32,
            background: `linear-gradient(135deg, ${COLORS.accent} 0%, #0095D9 100%)`,
            color: "#001B4E",
            fontSize: 54,
            fontWeight: 800,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 24px 70px rgba(0, 186, 242, 0.45)",
            transform: `scale(${logoPop})`,
            opacity: logoPop,
          }}
        >
          SB
        </div>

        {/* Brand Wordmark */}
        <h1
          style={{
            opacity: brandOp,
            transform: `translateY(${brandY}px)`,
            filter: `blur(${brandBlur}px)`,
            fontSize: 78,
            fontWeight: 800,
            letterSpacing: "-0.03em",
            color: COLORS.primary,
            margin: 0,
          }}
        >
          Paytm StockBridge AI
        </h1>

        {/* Tagline */}
        <div
          style={{
            opacity: tagOp,
            transform: `translateY(${tagY}px)`,
            filter: `blur(${tagBlur}px)`,
            fontSize: 40,
            fontWeight: 700,
            color: COLORS.accentBright,
          }}
        >
          Finance the need, not unnecessary debt.
        </div>

        {/* Team Credit */}
        <div
          style={{
            opacity: teamOp,
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 26,
            fontWeight: 600,
            color: "#CBD5E1",
            letterSpacing: "0.08em",
            marginTop: 12,
          }}
        >
          TEAM THENEXTBIGTHING • RUDRA, SWETA, BHOOMI • PS-3 CREDIT
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
