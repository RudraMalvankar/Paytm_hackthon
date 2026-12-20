import React from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import { loadFont as loadJakarta } from "@remotion/google-fonts/PlusJakartaSans";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
import { COLORS, TIMELINE } from "./constants";
import { HookScene } from "./scenes/HookScene";
import { RevealScene } from "./scenes/RevealScene";
import { OptimiserScene } from "./scenes/OptimiserScene";
import { LenderScene } from "./scenes/LenderScene";
import { CloseScene } from "./scenes/CloseScene";

loadJakarta("normal", { weights: ["500", "600", "700", "800"], subsets: ["latin"] });
loadMono("normal", { weights: ["500", "700"], subsets: ["latin"] });

export const MainVideo: React.FC = () => {
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.background,
        fontFamily: "'Plus Jakarta Sans', sans-serif",
      }}
    >
      <Sequence from={Math.round(TIMELINE.hook.start * fps)} durationInFrames={Math.round(TIMELINE.hook.duration * fps)}>
        <HookScene />
      </Sequence>
      <Sequence from={Math.round(TIMELINE.reveal.start * fps)} durationInFrames={Math.round(TIMELINE.reveal.duration * fps)}>
        <RevealScene />
      </Sequence>
      <Sequence from={Math.round(TIMELINE.optimiser.start * fps)} durationInFrames={Math.round(TIMELINE.optimiser.duration * fps)}>
        <OptimiserScene />
      </Sequence>
      <Sequence from={Math.round(TIMELINE.lender.start * fps)} durationInFrames={Math.round(TIMELINE.lender.duration * fps)}>
        <LenderScene />
      </Sequence>
      <Sequence from={Math.round(TIMELINE.close.start * fps)} durationInFrames={Math.round(TIMELINE.close.duration * fps)}>
        <CloseScene />
      </Sequence>
    </AbsoluteFill>
  );
};
