import React from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, fadeIn, scaleIn, slideIn, useCompoundExit } from "../utils/animations";

const CARDS = [
  { label: "Festival Stock Order", value: "₹35,000", sub: "Monthly supplier invoice", accent: false },
  { label: "Own Cash in Hand", value: "₹10,000", sub: "Available working funds", accent: false },
  { label: "Working Capital Gap", value: "₹25,000", sub: "Traditional loans reject or over-lend", accent: true },
];

export const PitchPSScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useCompoundExit(frame, fps, 15.0, 0.45);

  const eyeOp = fadeIn(frame, fps, 0.1, 0.4);
  const eyeY = slideIn(frame, fps, 0.1, 20, 0.45);
  const eyeBlur = blurIn(frame, fps, 0.1, 0.4, 8);

  const titleOp = fadeIn(frame, fps, 0.35, 0.5);
  const titleY = slideIn(frame, fps, 0.35, 36, 0.55);
  const titleBlur = blurIn(frame, fps, 0.35, 0.5, 10);

  const noteOp = fadeIn(frame, fps, 9.2, 0.45);
  const noteY = slideIn(frame, fps, 9.2, 18, 0.45);
  const noteBlur = blurIn(frame, fps, 9.2, 0.45, 6);

  return (
    <AbsoluteFill
      style={{
        opacity: exit.opacity,
        transform: `scale(${exit.scale})`,
        filter: `blur(${exit.blur}px)`,
      }}
    >
      <Audio src={staticFile("p-vo-1.mp3")} />
      <MidnightBackdrop orbColor={COLORS.accent} lightSweepAtSec={3.0} />

      <AbsoluteFill style={{ padding: "100px 130px", justifyContent: "center", gap: 36, zIndex: 10 }}>
        <div
          style={{
            opacity: eyeOp,
            transform: `translateY(${eyeY}px)`,
            filter: `blur(${eyeBlur}px)`,
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 24,
            fontWeight: 700,
            letterSpacing: "0.12em",
            color: COLORS.accentBright,
            textTransform: "uppercase",
          }}
        >
          PS-3 Credit: Grow the Book & the Segments • Persona: Ramesh (Kirana)
        </div>

        <h1
          style={{
            opacity: titleOp,
            transform: `translateY(${titleY}px)`,
            filter: `blur(${titleBlur}px)`,
            fontSize: 76,
            fontWeight: 800,
            lineHeight: 1.07,
            letterSpacing: "-0.03em",
            color: COLORS.primary,
            maxWidth: 1520,
            margin: 0,
          }}
        >
          Small merchants lose sales when they{" "}
          <span style={{ color: COLORS.accent }}>cannot afford stock</span>.
        </h1>

        <div style={{ display: "flex", gap: 28, marginTop: 8 }}>
          {CARDS.map((c, i) => {
            const delay = 3.2 + i * 0.22;
            const op = fadeIn(frame, fps, delay, 0.45);
            const x = slideIn(frame, fps, delay, 48, 0.5);
            const sc = scaleIn(frame, fps, delay, 0.92, 1, 0.5);
            const bl = blurIn(frame, fps, delay, 0.45, 8);
            return (
              <div
                key={c.label}
                style={{
                  flex: 1,
                  opacity: op,
                  transform: `translateX(${x}px) scale(${sc})`,
                  filter: `blur(${bl}px)`,
                  background: c.accent ? "rgba(0, 186, 242, 0.14)" : "rgba(255, 255, 255, 0.06)",
                  border: `1.5px solid ${c.accent ? "rgba(56, 210, 255, 0.65)" : "rgba(255, 255, 255, 0.14)"}`,
                  borderRadius: 24,
                  padding: "34px 36px",
                }}
              >
                <div style={{ fontSize: 24, color: COLORS.muted, fontWeight: 600 }}>{c.label}</div>
                <div style={{ fontSize: 60, fontWeight: 800, color: c.accent ? COLORS.accentBright : COLORS.primary, marginTop: 8 }}>
                  {c.value}
                </div>
                <div style={{ fontSize: 22, color: c.accent ? "#E0F2FE" : "#94A3B8", marginTop: 6 }}>{c.sub}</div>
              </div>
            );
          })}
        </div>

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
          Today’s lending stops at approve/reject: <span style={{ color: COLORS.danger }}>no purchase check</span>,{" "}
          <span style={{ color: COLORS.danger }}>no help if unaffordable</span>.
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
