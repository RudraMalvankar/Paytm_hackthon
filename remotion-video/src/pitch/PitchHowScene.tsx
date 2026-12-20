import React from "react";
import { AbsoluteFill, Audio, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_SMOOTH, fadeIn, slideIn, springPop, useCompoundExit } from "../utils/animations";

const PILLARS = [
  { title: "1. Invoice & Regional Voice", desc: "OCR + speech AI extract SKUs & verify suppliers." },
  { title: "2. 60-Day Paytm UPI QR", desc: "Consented inflows + expenses set a ₹18,000 safe limit." },
];

export const PitchHowScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useCompoundExit(frame, fps, 13.5, 0.45);

  const headOp = fadeIn(frame, fps, 0.1, 0.45);
  const headY = slideIn(frame, fps, 0.1, -24, 0.45);
  const headBlur = blurIn(frame, fps, 0.1, 0.45, 8);

  const bezelPop = springPop(frame, fps, 0.25, { damping: 15, stiffness: 200, mass: 0.75 });
  const tilt = interpolate(bezelPop, [0, 1], [5, 1]);
  const uiSwap = interpolate(frame, [6.2 * fps, 6.8 * fps], [0, 1], {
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
      <Audio src={staticFile("p-vo-2.mp3")} />
      <MidnightBackdrop orbColor={COLORS.accent} lightSweepAtSec={6.4} />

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
            How We Solve It: <span style={{ color: COLORS.accent }}>AI + Consented UPI QR</span>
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
            PURCHASE-LINKED UNDERWRITING
          </div>
        </div>

        <div style={{ display: "flex", gap: 36, flex: 1, alignItems: "center" }}>
          <div style={{ flex: 0.72, display: "flex", flexDirection: "column", gap: 26 }}>
            {PILLARS.map((p, i) => {
              const delay = 1.2 + i * 4.8;
              const op = fadeIn(frame, fps, delay, 0.45);
              const x = slideIn(frame, fps, delay, -40, 0.5);
              const bl = blurIn(frame, fps, delay, 0.45, 8);
              return (
                <div
                  key={p.title}
                  style={{
                    opacity: op,
                    transform: `translateX(${x}px)`,
                    filter: `blur(${bl}px)`,
                    background: "rgba(255,255,255,0.07)",
                    border: "1px solid rgba(255,255,255,0.16)",
                    borderLeft: `6px solid ${i === 0 ? COLORS.accent : COLORS.highlight}`,
                    borderRadius: 20,
                    padding: "28px 30px",
                  }}
                >
                  <div style={{ fontSize: 28, fontWeight: 700, color: i === 0 ? COLORS.accentBright : "#34D399", marginBottom: 8 }}>
                    {p.title}
                  </div>
                  <div style={{ fontSize: 24, color: "#E2E8F0", lineHeight: 1.4 }}>{p.desc}</div>
                </div>
              );
            })}
          </div>

          <div
            style={{
              flex: 1.58,
              height: 760,
              borderRadius: 24,
              background: "#0B1938",
              border: "1.5px solid rgba(56, 210, 255, 0.4)",
              padding: 12,
              boxShadow: "0 30px 85px rgba(0, 0, 0, 0.55)",
              transform: `perspective(1400px) rotateY(-${tilt}deg) scale(${0.92 + 0.08 * bezelPop})`,
              opacity: bezelPop,
              overflow: "hidden",
              position: "relative",
            }}
          >
            <div style={{ width: "100%", height: "100%", borderRadius: 16, overflow: "hidden", position: "relative", backgroundColor: "#F6F8FB" }}>
              <Img src={staticFile("ui-step1.png")} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", opacity: 1 - uiSwap }} />
              <Img src={staticFile("ui-step2.png")} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", opacity: uiSwap }} />
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
