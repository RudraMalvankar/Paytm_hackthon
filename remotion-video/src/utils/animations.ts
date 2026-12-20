import { Easing, interpolate, spring } from "remotion";

export const EASE_OUT_EXPO = Easing.bezier(0.16, 1, 0.3, 1);
export const EASE_SMOOTH = Easing.bezier(0.25, 0.1, 0.25, 1);
export const EASE_DRAMATIC = Easing.bezier(0.7, 0, 0.3, 1);

export function fadeIn(
  frame: number,
  fps: number,
  delaySec = 0,
  durationSec = 0.45
): number {
  const start = delaySec * fps;
  const end = start + durationSec * fps;
  return interpolate(frame, [start, end], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT_EXPO,
  });
}

export function slideIn(
  frame: number,
  fps: number,
  delaySec = 0,
  fromPx = 36,
  durationSec = 0.5
): number {
  const start = delaySec * fps;
  const end = start + durationSec * fps;
  return interpolate(frame, [start, end], [fromPx, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT_EXPO,
  });
}

export function scaleIn(
  frame: number,
  fps: number,
  delaySec = 0,
  fromScale = 0.92,
  toScale = 1,
  durationSec = 0.5
): number {
  const start = delaySec * fps;
  const end = start + durationSec * fps;
  return interpolate(frame, [start, end], [fromScale, toScale], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT_EXPO,
  });
}

export function blurIn(
  frame: number,
  fps: number,
  delaySec = 0,
  durationSec = 0.45,
  fromBlur = 10
): number {
  const start = delaySec * fps;
  const end = start + durationSec * fps;
  return interpolate(frame, [start, end], [fromBlur, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT_EXPO,
  });
}

export function springPop(
  frame: number,
  fps: number,
  delaySec = 0,
  config?: { damping?: number; stiffness?: number; mass?: number }
): number {
  const delayFrames = Math.round(delaySec * fps);
  if (frame < delayFrames) return 0;
  return spring({
    frame: frame - delayFrames,
    fps,
    config: {
      damping: config?.damping ?? 13,
      stiffness: config?.stiffness ?? 220,
      mass: config?.mass ?? 0.6,
    },
  });
}

export function useCompoundExit(
  frame: number,
  fps: number,
  sceneDurationSec: number,
  exitDurationSec = 0.4
) {
  const start = (sceneDurationSec - exitDurationSec) * fps;
  const end = sceneDurationSec * fps;
  return {
    opacity: interpolate(frame, [start, end], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: EASE_SMOOTH,
    }),
    scale: interpolate(frame, [start, end], [1, 0.95], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: EASE_SMOOTH,
    }),
    blur: interpolate(frame, [start, end], [0, 8], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: EASE_SMOOTH,
    }),
  };
}
