import React from "react";
import { AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_DRAMATIC, EASE_OUT_EXPO, fadeIn, slideIn, springPop } from "../utils/animations";

const ECOSYSTEM = [
  { label: "Kirana Merchant", angle: 0 },
  { label: "Paytm UPI QR", angle: 90 },
  { label: "Bank / NBFC KFS", angle: 180 },
  { label: "Verified Supplier", angle: 270 },
];

export const EcosystemCloseScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Phase 1 (0-4.2s): 4 Ecosystem nodes orbit; Phase 2 (4.2s+): Converge into SB Lockup
  const converge = interpolate(frame, [4.0 * fps, 5.1 * fps], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_DRAMATIC,
  });

  const orbitAngle = (frame / fps) * 28;
  const logoPop = springPop(frame, fps, 4.7, { damping: 12, stiffness: 220, mass: 0.7 });
  const titleOp = fadeIn(frame, fps, 5.0, 0.45);
  const titleY = slideIn(frame, fps, 5.0, 24, 0.5);
  const titleBlur = blurIn(frame, fps, 5.0, 0.45, 8);

  const tagOp = fadeIn(frame, fps, 5.5, 0.45);
  const teamOp = fadeIn(frame, fps, 6.1, 0.45);

  return (
    <AbsoluteFill>
      <Audio src={staticFile("s-vo-4.mp3")} />
      <MidnightBackdrop orbColor={COLORS.accent} lightSweepAtSec={5.0} />

      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", zIndex: 10 }}>
        {/* Orbital Ecosystem Nodes */}
        {ECOSYSTEM.map((node, i) => {
          const rad = ((node.angle + orbitAngle) * Math.PI) / 180;
          const radius = 320 * (1 - converge);
          const x = Math.cos(rad) * radius * 1.45;
          const y = Math.sin(rad) * radius * 0.75;
          const op = fadeIn(frame, fps, 0.15 + i * 0.12, 0.4) * (1 - converge);
          return (
            <div
              key={node.label}
              style={{
                position: "absolute",
                transform: `translate(${x}px, ${y}px) scale(${1 - converge * 0.6})`,
                opacity: op,
                background: "rgba(13, 33, 77, 0.85)",
                border: "1.5px solid rgba(56, 210, 255, 0.5)",
                borderRadius: 18,
                padding: "20px 32px",
                color: COLORS.primary,
                fontSize: 28,
                fontWeight: 700,
                boxShadow: "0 16px 40px rgba(0, 186, 242, 0.25)",
              }}
            >
              {node.label}
            </div>
          );
        })}

        {/* Final Brand Lockup */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 24, textAlign: "center" }}>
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
              boxShadow: "0 24px 80px rgba(0, 186, 242, 0.55)",
              transform: `scale(${logoPop})`,
              opacity: logoPop,
            }}
          >
            SB
          </div>

          <h1
            style={{
              opacity: titleOp,
              transform: `translateY(${titleY}px)`,
              filter: `blur(${titleBlur}px)`,
              fontSize: 78,
              fontWeight: 800,
              letterSpacing: "-0.03em",
              color: COLORS.primary,
              margin: 0,
            }}
          >
            Paytm StockBridge AI
          </h1>

          <div
            style={{
              opacity: tagOp,
              fontSize: 40,
              fontWeight: 700,
              color: COLORS.accentBright,
            }}
          >
            Finance the need, not unnecessary debt.
          </div>

          <div
            style={{
              opacity: teamOp,
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 24,
              fontWeight: 600,
              color: "#CBD5E1",
              letterSpacing: "0.08em",
              marginTop: 8,
            }}
          >
            TEAM THENEXTBIGTHING • RUDRA, SWETA, BHOOMI • PS-3 CREDIT
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
