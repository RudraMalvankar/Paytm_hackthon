import React from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import { loadFont as loadJakarta } from "@remotion/google-fonts/PlusJakartaSans";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
import { COLORS } from "../constants";
import { PitchPSScene } from "./PitchPSScene";
import { PitchHowScene } from "./PitchHowScene";
import { PitchSolutionScene } from "./PitchSolutionScene";
import { PitchWinScene } from "./PitchWinScene";

loadJakarta("normal", { weights: ["500", "600", "700", "800"], subsets: ["latin"] });
loadMono("normal", { weights: ["500", "700"], subsets: ["latin"] });

export const PitchVideo: React.FC = () => {
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.background,
        fontFamily: "'Plus Jakarta Sans', sans-serif",
      }}
    >
      <Sequence from={0} durationInFrames={Math.round(15.0 * fps)}>
        <PitchPSScene />
      </Sequence>
      <Sequence from={Math.round(15.0 * fps)} durationInFrames={Math.round(13.5 * fps)}>
        <PitchHowScene />
      </Sequence>
      <Sequence from={Math.round(28.5 * fps)} durationInFrames={Math.round(14.7 * fps)}>
        <PitchSolutionScene />
      </Sequence>
      <Sequence from={Math.round(43.2 * fps)} durationInFrames={Math.round(15.8 * fps)}>
        <PitchWinScene />
      </Sequence>
    </AbsoluteFill>
  );
};
