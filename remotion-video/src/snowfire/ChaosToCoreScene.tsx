import React from "react";
import { AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_DRAMATIC, EASE_OUT_EXPO, fadeIn, slideIn, springPop, useCompoundExit } from "../utils/animations";

const FRAGMENTS = [
  { text: "Supplier Invoice ₹35,000", x: -520, y: -230, rot: -8, color: "#94A3B8" },
  { text: "Informal Lender: 36% APR?", x: 480, y: -210, rot: 7, color: "#F87171" },
  { text: "Generic Loan: REJECTED", x: -490, y: 200, rot: 5, color: "#F87171" },
  { text: "60-Day Paytm UPI QR", x: 510, y: 190, rot: -6, color: "#38D2FF" },
  { text: "Cash in Hand: ₹10,000", x: 0, y: -290, rot: 2, color: "#34D399" },
];

export const ChaosToCoreScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useCompoundExit(frame, fps, 7.5, 0.4);

  // Phase 1 (0-3.6s): Scattered chaos; Phase 2 (3.6s-7.5s): Magnetic converge into SB core
  const converge = interpolate(frame, [3.6 * fps, 4.7 * fps], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_DRAMATIC,
  });

  const corePop = springPop(frame, fps, 4.35, { damping: 11, stiffness: 240, mass: 0.65 });
  const ringProg = interpolate(frame, [4.35 * fps, 5.6 * fps], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT_EXPO,
  });

  const titleOp = fadeIn(frame, fps, 0.25, 0.45);
  const titleY = slideIn(frame, fps, 0.25, 30, 0.5);
  const titleBlur = blurIn(frame, fps, 0.25, 0.45, 10);

  const subOp = fadeIn(frame, fps, 4.7, 0.45);
  const subY = slideIn(frame, fps, 4.7, 20, 0.45);
  const subBlur = blurIn(frame, fps, 4.7, 0.45, 8);

  return (
    <AbsoluteFill
      style={{
        opacity: exit.opacity,
        transform: `scale(${exit.scale})`,
        filter: `blur(${exit.blur}px)`,
      }}
    >
      <Audio src={staticFile("s-vo-1.mp3")} />
      <MidnightBackdrop orbColor={COLORS.accent} lightSweepAtSec={4.4} />

      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", zIndex: 10 }}>
        {/* Fragmented Floating Cards converging into center */}
        {FRAGMENTS.map((f, i) => {
          const enterOp = fadeIn(frame, fps, 0.2 + i * 0.12, 0.4);
          const floatY = Math.sin((frame / fps) * 2 + i) * 12;
          const x = f.x * (1 - converge);
          const y = (f.y + floatY) * (1 - converge);
          const scale = (1 - converge * 0.65) * (0.85 + 0.15 * enterOp);
          const op = enterOp * (1 - converge);
          return (
            <div
              key={f.text}
              style={{
                position: "absolute",
                transform: `translate(${x}px, ${y}px) rotate(${f.rot * (1 - converge)}deg) scale(${scale})`,
                opacity: op,
                background: "rgba(13, 33, 77, 0.78)",
                border: `1.5px solid ${f.color}66`,
                borderRadius: 16,
                padding: "18px 28px",
                color: f.color,
                fontSize: 26,
                fontWeight: 700,
                boxShadow: `0 16px 40px rgba(0,0,0,0.4)`,
                whiteSpace: "nowrap",
              }}
            >
              {f.text}
            </div>
          );
        })}

        {/* Central Headline (before converge) */}
        <h1
          style={{
            position: "absolute",
            opacity: titleOp * (1 - converge),
            transform: `translateY(${titleY}px) scale(${1 - converge * 0.15})`,
            filter: `blur(${titleBlur + converge * 8}px)`,
            fontSize: 72,
            fontWeight: 800,
            color: COLORS.primary,
            textAlign: "center",
            maxWidth: 1100,
            lineHeight: 1.1,
            margin: 0,
          }}
        >
          Fragmented invoices & cash flows{" "}
          <span style={{ color: COLORS.danger }}>block small merchants</span>.
        </h1>

        {/* Shockwave Ring on Converge */}
        <div
          style={{
            position: "absolute",
            width: 240,
            height: 240,
            borderRadius: "50%",
            border: `3px solid ${COLORS.accentBright}`,
            transform: `scale(${0.3 + ringProg * 2.4})`,
            opacity: interpolate(ringProg, [0, 0.25, 1], [0, 0.85, 0]),
            pointerEvents: "none",
          }}
        />

        {/* Converged Intelligence Core */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 22,
            opacity: corePop,
            transform: `scale(${corePop})`,
          }}
        >
          <div
            style={{
              width: 128,
              height: 128,
              borderRadius: 30,
              background: `linear-gradient(135deg, ${COLORS.accent} 0%, #0095D9 100%)`,
              color: "#001B4E",
              fontSize: 52,
              fontWeight: 800,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 80px rgba(0, 186, 242, 0.6)",
            }}
          >
            SB
          </div>
          <div
            style={{
              opacity: subOp,
              transform: `translateY(${subY}px)`,
              filter: `blur(${subBlur}px)`,
              fontSize: 48,
              fontWeight: 800,
              color: COLORS.primary,
            }}
          >
            One Intelligence Layer. <span style={{ color: COLORS.accentBright }}>Zero Over-Borrowing.</span>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
