import React from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, TIMELINE } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, fadeIn, scaleIn, slideIn, useCompoundExit } from "../utils/animations";

const CARDS = [
  { label: "Festival Stock Order", value: "₹35,000", sub: "Monthly supplier invoice", accent: false },
  { label: "Own Cash in Hand", value: "₹10,000", sub: "Available working funds", accent: false },
  { label: "Working Capital Gap", value: "₹25,000", sub: "Traditional loans reject or over-lend", accent: true },
];

export const HookScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useCompoundExit(frame, fps, TIMELINE.hook.duration, 0.45);

  const eyeOp = fadeIn(frame, fps, 0.1, 0.4);
  const eyeY = slideIn(frame, fps, 0.1, 24, 0.45);
  const eyeBlur = blurIn(frame, fps, 0.1, 0.4, 8);

  const titleOp = fadeIn(frame, fps, 0.3, 0.5);
  const titleY = slideIn(frame, fps, 0.3, 42, 0.55);
  const titleBlur = blurIn(frame, fps, 0.3, 0.5, 10);

  const noteOp = fadeIn(frame, fps, 4.6, 0.45);
  const noteY = slideIn(frame, fps, 4.6, 20, 0.45);
  const noteBlur = blurIn(frame, fps, 4.6, 0.45, 6);

  return (
    <AbsoluteFill
      style={{
        opacity: exit.opacity,
        transform: `scale(${exit.scale})`,
        filter: `blur(${exit.blur}px)`,
      }}
    >
      <Audio src={staticFile("vo-1.mp3")} />
      <MidnightBackdrop orbColor={COLORS.accent} lightSweepAtSec={2.2} />

      <AbsoluteFill style={{ padding: "110px 140px", justifyContent: "center", gap: 38, zIndex: 10 }}>
        {/* Eyebrow */}
        <div
          style={{
            opacity: eyeOp,
            transform: `translateY(${eyeY}px)`,
            filter: `blur(${eyeBlur}px)`,
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 26,
            fontWeight: 700,
            letterSpacing: "0.14em",
            color: COLORS.accentBright,
            textTransform: "uppercase",
          }}
        >
          Persona: Ramesh • Kirana Store Owner
        </div>

        {/* Display Headline */}
        <h1
          style={{
            opacity: titleOp,
            transform: `translateY(${titleY}px)`,
            filter: `blur(${titleBlur}px)`,
            fontFamily: "'Plus Jakarta Sans', sans-serif",
            fontSize: 80,
            fontWeight: 800,
            lineHeight: 1.06,
            letterSpacing: "-0.03em",
            color: COLORS.primary,
            maxWidth: 1480,
            margin: 0,
          }}
        >
          Small merchants lose sales when they{" "}
          <span style={{ color: COLORS.accent }}>cannot afford stock</span>.
        </h1>

        {/* Staggered Cascade of 3 Cards */}
        <div style={{ display: "flex", gap: 28, marginTop: 10 }}>
          {CARDS.map((card, i) => {
            const delay = 1.45 + i * 0.18;
            const op = fadeIn(frame, fps, delay, 0.45);
            const x = slideIn(frame, fps, delay, 50, 0.5);
            const sc = scaleIn(frame, fps, delay, 0.92, 1, 0.5);
            const bl = blurIn(frame, fps, delay, 0.45, 8);
            return (
              <div
                key={card.label}
                style={{
                  flex: 1,
                  opacity: op,
                  transform: `translateX(${x}px) scale(${sc})`,
                  filter: `blur(${bl}px)`,
                  background: card.accent ? "rgba(0, 186, 242, 0.14)" : "rgba(255, 255, 255, 0.06)",
                  border: `1.5px solid ${card.accent ? "rgba(56, 210, 255, 0.65)" : "rgba(255, 255, 255, 0.14)"}`,
                  borderRadius: 24,
                  padding: "34px 36px",
                  boxShadow: card.accent ? "0 20px 60px rgba(0, 186, 242, 0.2)" : "none",
                }}
              >
                <div style={{ fontSize: 24, color: COLORS.muted, fontWeight: 600 }}>{card.label}</div>
                <div
                  style={{
                    fontSize: 60,
                    fontWeight: 800,
                    color: card.accent ? COLORS.accentBright : COLORS.primary,
                    marginTop: 8,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {card.value}
                </div>
                <div style={{ fontSize: 22, color: card.accent ? "#E0F2FE" : "#94A3B8", marginTop: 6 }}>
                  {card.sub}
                </div>
              </div>
            );
          })}
        </div>

        {/* Contrast Note */}
        <div
          style={{
            opacity: noteOp,
            transform: `translateY(${noteY}px)`,
            filter: `blur(${noteBlur}px)`,
            fontSize: 28,
            fontWeight: 600,
            color: "#CBD5E1",
          }}
        >
          Traditional lending: <span style={{ color: COLORS.danger }}>Rejects the order</span> or pushes{" "}
          <span style={{ color: COLORS.danger }}>unnecessary debt</span>.
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
