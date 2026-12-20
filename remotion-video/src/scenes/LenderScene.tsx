import React from "react";
import { AbsoluteFill, Audio, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, TIMELINE } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_SMOOTH, fadeIn, scaleIn, slideIn, useCompoundExit } from "../utils/animations";

const CHIPS = [
  { title: "Key Fact Statement (KFS)", desc: "Transparent APR, tenure & daily deduction before disbursement." },
  { title: "Direct Supplier Payout", desc: "Funds settle directly to verified supplier UPI / bank account." },
  { title: "Daily QR Auto-Repay", desc: "Repayments scale smoothly with daily Paytm UPI QR cash flow." },
];

export const LenderScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useCompoundExit(frame, fps, TIMELINE.lender.duration, 0.45);

  const headOp = fadeIn(frame, fps, 0.1, 0.45);
  const headY = slideIn(frame, fps, 0.1, -24, 0.45);
  const headBlur = blurIn(frame, fps, 0.1, 0.45, 8);

  const frameOp = fadeIn(frame, fps, 0.25, 0.5);
  const frameY = slideIn(frame, fps, 0.25, 36, 0.55);
  const frameBlur = blurIn(frame, fps, 0.25, 0.5, 10);
  const panY = interpolate(frame, [0, TIMELINE.lender.duration * fps], [0, -35], {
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
      <Audio src={staticFile("vo-4.mp3")} />
      <MidnightBackdrop orbColor={COLORS.accent} lightSweepAtSec={2.4} />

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
            Lender KFS, <span style={{ color: COLORS.accent }}>Direct Payout</span> & QR Repay
          </h2>
          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 22,
              fontWeight: 700,
              color: "#34D399",
              background: "rgba(16, 185, 129, 0.14)",
              border: "1px solid rgba(52, 211, 153, 0.45)",
              padding: "10px 22px",
              borderRadius: 999,
            }}
          >
            RBI-ALIGNED NBFC FLOW
          </div>
        </div>

        {/* Center-left Lender Dashboard + Fanned Compliance Chips Right */}
        <div style={{ display: "flex", gap: 36, flex: 1, alignItems: "center" }}>
          <div
            style={{
              flex: 1.5,
              height: 750,
              borderRadius: 24,
              background: "#0B1938",
              border: "1.5px solid rgba(56, 210, 255, 0.35)",
              padding: 12,
              boxShadow: "0 30px 80px rgba(0, 0, 0, 0.55)",
              overflow: "hidden",
              opacity: frameOp,
              transform: `translateY(${frameY}px) scale(${scaleIn(frame, fps, 0.25, 0.94, 1, 0.55)})`,
              filter: `blur(${frameBlur}px)`,
            }}
          >
            <Img
              src={staticFile("ui-lender.png")}
              style={{
                width: "100%",
                height: "110%",
                objectFit: "cover",
                objectPosition: "top center",
                transform: `translateY(${panY}px)`,
                borderRadius: 16,
              }}
            />
          </div>

          {/* Fanned Chips */}
          <div style={{ flex: 0.8, display: "flex", flexDirection: "column", gap: 22 }}>
            {CHIPS.map((c, i) => {
              const delay = 0.8 + i * 0.2;
              const op = fadeIn(frame, fps, delay, 0.45);
              const x = slideIn(frame, fps, delay, 60, 0.5);
              const rot = interpolate(op, [0, 1], [4 - i * 1.5, 0]);
              const bl = blurIn(frame, fps, delay, 0.45, 8);
              return (
                <div
                  key={c.title}
                  style={{
                    opacity: op,
                    transform: `translateX(${x}px) rotate(${rot}deg)`,
                    filter: `blur(${bl}px)`,
                    background: "rgba(255, 255, 255, 0.07)",
                    border: "1px solid rgba(255, 255, 255, 0.16)",
                    borderRadius: 20,
                    padding: "26px 28px",
                  }}
                >
                  <div style={{ fontSize: 26, fontWeight: 700, color: COLORS.accentBright, marginBottom: 6 }}>
                    {c.title}
                  </div>
                  <div style={{ fontSize: 22, color: "#CBD5E1", lineHeight: 1.38 }}>{c.desc}</div>
                </div>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
