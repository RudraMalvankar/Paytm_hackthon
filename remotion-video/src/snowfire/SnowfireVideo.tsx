import React from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import { loadFont as loadJakarta } from "@remotion/google-fonts/PlusJakartaSans";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
import { COLORS } from "../constants";
import { ChaosToCoreScene } from "./ChaosToCoreScene";
import { UnifiedIntelligenceScene } from "./UnifiedIntelligenceScene";
import { KineticOptimiserScene } from "./KineticOptimiserScene";
import { EcosystemCloseScene } from "./EcosystemCloseScene";

loadJakarta("normal", { weights: ["500", "600", "700", "800"], subsets: ["latin"] });
loadMono("normal", { weights: ["500", "700"], subsets: ["latin"] });

export const SnowfireVideo: React.FC = () => {
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.background,
        fontFamily: "'Plus Jakarta Sans', sans-serif",
      }}
    >
      <Sequence from={0} durationInFrames={Math.round(7.5 * fps)}>
        <ChaosToCoreScene />
      </Sequence>
      <Sequence from={Math.round(7.5 * fps)} durationInFrames={Math.round(9.0 * fps)}>
        <UnifiedIntelligenceScene />
      </Sequence>
      <Sequence from={Math.round(16.5 * fps)} durationInFrames={Math.round(7.5 * fps)}>
        <KineticOptimiserScene />
      </Sequence>
      <Sequence from={Math.round(24.0 * fps)} durationInFrames={Math.round(10.0 * fps)}>
        <EcosystemCloseScene />
      </Sequence>
    </AbsoluteFill>
  );
};
