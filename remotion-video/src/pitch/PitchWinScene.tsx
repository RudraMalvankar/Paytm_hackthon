import React from "react";
import { AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../constants";
import { MidnightBackdrop } from "../components/Atmosphere";
import { blurIn, EASE_DRAMATIC, fadeIn, scaleIn, slideIn, springPop } from "../utils/animations";

const WIN_PILLARS = [
  { tag: "MOAT", title: "Paytm-Native QR Data", desc: "Real-time consented UPI inflows & verified supplier network." },
  { tag: "USP", title: "Safe Order Optimisation", desc: "Only platform rebuilding unaffordable orders instead of rejecting." },
  { tag: "PILOT", title: "60 Days • 200 Merchants", desc: "+10 pts completion, −15% debt, −30% time, 80%+ CSAT." },
  { tag: "SCALE", title: "₹100 Cr Annual Volume", desc: "10,000 target kiranas × ₹25k × 4 cycles/year." },
];

export const PitchWinScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Phase 1 (0-10.2s): 4 Winning Pillars; Phase 2 (10.2s-15.8s): Converge to Brand Lockup
  const converge = interpolate(frame, [10.2 * fps, 11.1 * fps], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_DRAMATIC,
  });

  const headOp = fadeIn(frame, fps, 0.1, 0.4) * (1 - converge);
  const logoPop = springPop(frame, fps, 10.7, { damping: 12, stiffness: 220, mass: 0.7 });
  const brandOp = fadeIn(frame, fps, 11.0, 0.45);
  const tagOp = fadeIn(frame, fps, 11.45, 0.45);
  const teamOp = fadeIn(frame, fps, 12.0, 0.45);

  return (
    <AbsoluteFill>
      <Audio src={staticFile("p-vo-4.mp3")} />
      <MidnightBackdrop orbColor={COLORS.accent} lightSweepAtSec={11.0} />

      {/* Phase 1: Why We Win Grid */}
      <AbsoluteFill
        style={{
          padding: "80px 120px",
          justifyContent: "center",
          gap: 32,
          zIndex: 10,
          opacity: 1 - converge,
          transform: `scale(${1 - converge * 0.08})`,
          filter: `blur(${converge * 10}px)`,
        }}
      >
        <div style={{ opacity: headOp }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 24, fontWeight: 700, color: COLORS.accentBright, letterSpacing: "0.12em" }}>
            WHY PAYTM STOCKBRIDGE AI WINS
          </div>
          <h2 style={{ fontSize: 58, fontWeight: 800, color: COLORS.primary, margin: "8px 0 0 0" }}>
            Built to Grow the Credit Book <span style={{ color: "#34D399" }}>Responsibly</span>
          </h2>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 26 }}>
          {WIN_PILLARS.map((p, i) => {
            const delay = 0.35 + i * 0.25;
            const op = fadeIn(frame, fps, delay, 0.45);
            const y = slideIn(frame, fps, delay, 32, 0.5);
            const sc = scaleIn(frame, fps, delay, 0.93, 1, 0.5);
            const bl = blurIn(frame, fps, delay, 0.45, 8);
            return (
              <div
                key={p.title}
                style={{
                  opacity: op,
                  transform: `translateY(${y}px) scale(${sc})`,
                  filter: `blur(${bl}px)`,
                  background: "rgba(255,255,255,0.07)",
                  border: "1.5px solid rgba(56,210,255,0.3)",
                  borderRadius: 22,
                  padding: "30px 34px",
                }}
              >
                <span
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 18,
                    fontWeight: 700,
                    color: COLORS.accentBright,
                    background: "rgba(0,186,242,0.16)",
                    padding: "5px 14px",
                    borderRadius: 999,
                  }}
                >
                  {p.tag}
                </span>
                <div style={{ fontSize: 32, fontWeight: 800, color: COLORS.primary, marginTop: 14 }}>{p.title}</div>
                <div style={{ fontSize: 23, color: "#CBD5E1", marginTop: 8, lineHeight: 1.38 }}>{p.desc}</div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>

      {/* Phase 2: Final Brand Lockup */}
      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          gap: 24,
          zIndex: 20,
          pointerEvents: "none",
        }}
      >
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
        <h1 style={{ opacity: brandOp, fontSize: 78, fontWeight: 800, letterSpacing: "-0.03em", color: COLORS.primary, margin: 0 }}>
          Paytm StockBridge AI
        </h1>
        <div style={{ opacity: tagOp, fontSize: 40, fontWeight: 700, color: COLORS.accentBright }}>
          Finance the need, not unnecessary debt.
        </div>
        <div style={{ opacity: teamOp, fontFamily: "'JetBrains Mono', monospace", fontSize: 24, fontWeight: 600, color: "#CBD5E1", letterSpacing: "0.08em", marginTop: 8 }}>
          TEAM THENEXTBIGTHING • RUDRA, SWETA, BHOOMI • PS-3 CREDIT
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
